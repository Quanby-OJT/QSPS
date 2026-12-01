import { describe, expect, it } from "vitest"

import {
	canSendExpediteRequest,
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
