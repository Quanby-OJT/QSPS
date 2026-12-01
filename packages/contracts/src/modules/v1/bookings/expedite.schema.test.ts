import { describe, expect, it } from "vitest"

import {
	ApproveExpediteSchema,
	ExpediteQueueRequestSchema,
	ExpediteRequestSchema,
	RejectExpediteSchema,
	RequestExpediteSchema,
} from "./expedite.schema.js"

const request = {
	serviceId: 1,
	locationId: 2,
	requestedDate: "2026-12-02",
	reason: "  Flight to Lagos on 3 December  ",
}

describe("expedite schemas (BKG-6)", () => {
	it("takes a request with a reason, trimmed, and no document", () => {
		expect(RequestExpediteSchema.parse(request)).toMatchObject({
			reason: "Flight to Lagos on 3 December",
			acceptedPolicyDocumentIds: [],
		})
	})

	it("needs a real date and a reason of at least ten characters", () => {
		expect(
			RequestExpediteSchema.safeParse({ ...request, requestedDate: "2026-02-30" }).success
		).toBe(false)
		expect(
			RequestExpediteSchema.safeParse({ ...request, requestedDate: "02/12/2026" }).success
		).toBe(false)
		expect(RequestExpediteSchema.safeParse({ ...request, reason: "urgent" }).success).toBe(false)
		expect(RequestExpediteSchema.safeParse({ ...request, reason: "x".repeat(1001) }).success).toBe(
			false
		)
	})

	it("accepts only an upload key for the travel document", () => {
		const fileKey = "form-uploads/pending/user-1/0b6f1c2e-6a2b-4c4e-9f1a-1b2c3d4e5f60.pdf"
		expect(
			RequestExpediteSchema.parse({
				...request,
				travelDocument: { fileKey, fileName: "ticket.pdf" },
			}).travelDocument
		).toEqual({ fileKey, fileName: "ticket.pdf" })
		expect(
			RequestExpediteSchema.safeParse({
				...request,
				travelDocument: { fileKey: "../../etc/passwd", fileName: "x" },
			}).success
		).toBe(false)
	})

	it("needs a reason to reject and a slot to approve", () => {
		expect(RejectExpediteSchema.safeParse({ bookingId: "31", reason: "  " }).success).toBe(false)
		expect(RejectExpediteSchema.parse({ bookingId: "31", reason: " No ticket " })).toEqual({
			bookingId: 31,
			reason: "No ticket",
		})
		expect(ApproveExpediteSchema.safeParse({ bookingId: 31 }).success).toBe(false)
		expect(ExpediteQueueRequestSchema.parse({})).toEqual({ status: "pending" })
	})

	it("reads dates from JSON strings", () => {
		const parsed = ExpediteRequestSchema.parse({
			bookingId: 31,
			referenceNumber: "QSPS-261130-AB12CD",
			status: "pending_payment",
			serviceId: 1,
			serviceName: "Yellow fever vaccination",
			locationId: 2,
			locationName: "Manila",
			requestedDate: "2026-12-02",
			reason: "Flight",
			travelDocumentName: null,
			feeCentavos: 150000,
			createdAt: "2026-11-30T01:00:00.000Z",
			decidedAt: "2026-11-30T02:00:00.000Z",
			rejectionReason: null,
			assignedSlot: {
				scheduleSlotId: 7,
				startsAt: "2026-12-02T01:00:00.000Z",
				endsAt: "2026-12-02T02:00:00.000Z",
			},
			holdExpiresAt: "2026-11-30T02:30:00.000Z",
		})
		expect(parsed.assignedSlot?.startsAt).toBeInstanceOf(Date)
		expect(parsed.holdExpiresAt).toBeInstanceOf(Date)
	})
})
