import { describe, expect, it } from "vitest"

import {
	bookingWizardStart,
	bookNormallyHref,
	canSendExpediteRequest,
	expediteDateHint,
	expediteDateLabel,
	expediteQueueSearch,
	expediteRequestPageRoute,
	expediteSlotLabel,
	expediteStatusLabel,
	expediteStatusVariant,
} from "./expedite"

describe("expedite helpers (BKG-6)", () => {
	it("names each stage of a request", () => {
		expect(expediteStatusLabel("pending_approval")).toBe("Waiting for approval")
		expect(expediteStatusLabel("pending_payment")).toBe("Approved: awaiting payment")
		expect(expediteStatusLabel("paid")).toBe("Approved and paid")
		expect(expediteStatusLabel("rejected")).toBe("Rejected")
		expect(expediteStatusLabel("cancelled")).toBe("Cancelled")
		expect(expediteStatusVariant("pending_approval")).toBe("default")
		expect(expediteStatusVariant("rejected")).toBe("destructive")
	})

	it("warns staff that a full slot goes over capacity", () => {
		expect(expediteSlotLabel({ remaining: 2, capacity: 5 })).toBe("2 places left")
		expect(expediteSlotLabel({ remaining: 1, capacity: 5 })).toBe("1 place left")
		expect(expediteSlotLabel({ remaining: 0, capacity: 5 })).toBe(
			"Full (5): approving adds one over capacity"
		)
	})

	it("sends a request only with a service, location, date and a real reason", () => {
		const draft = {
			serviceId: 1,
			locationId: 2,
			requestedDate: "2026-12-02",
			reason: "Flight on 3 December",
			uploading: false,
		}
		expect(canSendExpediteRequest(draft)).toBe(true)
		expect(canSendExpediteRequest({ ...draft, serviceId: null })).toBe(false)
		expect(canSendExpediteRequest({ ...draft, requestedDate: "" })).toBe(false)
		expect(canSendExpediteRequest({ ...draft, reason: "urgent" })).toBe(false)
		expect(canSendExpediteRequest({ ...draft, uploading: true })).toBe(false)
	})
})

describe("expedite request page and dates (RON-297)", () => {
	const rules = { enabled: true, maxDaysAhead: 90 }

	it("shows the form to clients only: staff who decide go to the queue, others are told", () => {
		expect(
			expediteRequestPageRoute({
				roles: ["Client"],
				permissions: ["bookings.expedite:request"],
			})
		).toBe("client")
		expect(expediteRequestPageRoute({ roles: ["Super Admin"], permissions: [] })).toBe("queue")
		expect(
			expediteRequestPageRoute({
				roles: ["Module Admin"],
				permissions: ["bookings.expedite:approve"],
			})
		).toBe("queue")
		expect(
			expediteRequestPageRoute({ roles: ["Cashier"], permissions: ["payments.onsite:collect"] })
		).toBe("staff")
		// A failed permission lookup shows the form; the API answers for itself.
		expect(expediteRequestPageRoute({ status: "error", roles: [], permissions: [] })).toBe("client")
	})

	it("says right away when a chosen date can be booked normally", () => {
		expect(
			expediteDateHint({ status: "available", requestable: false, openSlotCount: 2 }, rules)
		).toEqual({
			tone: "open",
			message:
				"This date still has 2 open slots. Book one of them normally instead of sending an expedite request.",
		})
		expect(
			expediteDateHint({ status: "available", requestable: false, openSlotCount: 1 }, rules).message
		).toContain("1 open slot.")
	})

	it("explains unavailable dates that can be requested, and those that cannot", () => {
		expect(
			expediteDateHint({ status: "fully_booked", requestable: true, openSlotCount: 0 }, rules)
		).toMatchObject({ tone: "ok", message: expect.stringContaining("fully booked") })
		expect(
			expediteDateHint({ status: "closed", requestable: true, openSlotCount: 0 }, rules)
		).toMatchObject({ tone: "ok", message: expect.stringContaining("closed") })
		expect(
			expediteDateHint({ status: "too_far", requestable: false, openSlotCount: 0 }, rules)
		).toEqual({ tone: "blocked", message: "Expedite requests can be sent up to 90 days ahead." })
		expect(
			expediteDateHint(
				{ status: "fully_booked", requestable: false, openSlotCount: 0 },
				{ enabled: false, maxDaysAhead: 90 }
			).tone
		).toBe("blocked")
		expect(expediteDateLabel({ status: "no_slots" })).toBe("No schedule")
	})

	it("links to normal booking on the chosen date, and reads that link back", () => {
		const href = bookNormallyHref(7, 3, "2026-12-09")
		expect(href).toBe("/book?serviceId=7&locationId=3&date=2026-12-09")
		const params = Object.fromEntries(new URLSearchParams(href.split("?")[1]))
		expect(bookingWizardStart(params)).toEqual({ serviceId: 7, locationId: 3, date: "2026-12-09" })
		expect(bookingWizardStart({ serviceId: "7", locationId: "x", date: "2026-12-09" })).toBeNull()
		expect(bookingWizardStart({})).toBeNull()
	})

	it("builds the staff queue's query with only the filters that are set", () => {
		expect(expediteQueueSearch({ status: "pending" })).toBe("status=pending")
		expect(
			expediteQueueSearch({
				status: "rejected",
				serviceId: 2,
				locationId: 4,
				dateFrom: "2026-12-01",
				dateTo: "2026-12-31",
			})
		).toBe("status=rejected&serviceId=2&locationId=4&dateFrom=2026-12-01&dateTo=2026-12-31")
	})
})
