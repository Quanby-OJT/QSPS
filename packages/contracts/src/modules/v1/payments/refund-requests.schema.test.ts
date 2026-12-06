import { describe, expect, it } from "vitest"

import { CancelAndRequestRefundSchema } from "../bookings/bookings.schema"
import {
	DecideRefundRequestSchema,
	FileRefundRequestSchema,
	SettleRefundRequestSchema,
} from "./refund-requests.schema"

describe("refund request schemas (PAY-7)", () => {
	it("files a refund by Reference Number, trimmed and uppercased, with a reason", () => {
		const parsed = FileRefundRequestSchema.safeParse({
			referenceNumber: " qsps-261201-ab12cd ",
			kind: "refund",
			reason: "Client can no longer travel",
		})
		expect(parsed.success).toBe(true)
		expect(parsed.data?.referenceNumber).toBe("QSPS-261201-AB12CD")
	})

	it("needs a reason and a known kind", () => {
		expect(
			FileRefundRequestSchema.safeParse({
				referenceNumber: "QSPS-261201-AB12CD",
				kind: "refund",
				reason: " ",
			}).success
		).toBe(false)
		expect(
			FileRefundRequestSchema.safeParse({
				referenceNumber: "QSPS-261201-AB12CD",
				kind: "chargeback",
				reason: "Client asked",
			}).success
		).toBe(false)
	})

	// RON-300: staff may refund the convenience fee too; off by default, needs a reason.
	it("leaves the convenience fee out unless staff include it, and then needs a reason", () => {
		const base = { referenceNumber: "QSPS-261201-AB12CD", kind: "refund" as const }
		expect(
			FileRefundRequestSchema.parse({ ...base, reason: "Client asked" }).includeConvenienceFee
		).toBe(false)
		expect(
			FileRefundRequestSchema.parse({
				...base,
				reason: "Office closed",
				includeConvenienceFee: true,
			}).includeConvenienceFee
		).toBe(true)
		expect(
			FileRefundRequestSchema.safeParse({ ...base, reason: "", includeConvenienceFee: true })
				.success
		).toBe(false)
	})

	it("does not let the client ask for the convenience fee back", () => {
		expect(
			CancelAndRequestRefundSchema.safeParse({ bookingId: 4, reason: "Trip off" }).success
		).toBe(true)
		expect(
			CancelAndRequestRefundSchema.safeParse({ bookingId: 4, includeConvenienceFee: true }).success
		).toBe(false)
	})

	it("approves without a note but needs one to reject", () => {
		expect(DecideRefundRequestSchema.safeParse({ id: 3, decision: "approve" }).success).toBe(true)
		expect(DecideRefundRequestSchema.safeParse({ id: 3, decision: "reject" }).success).toBe(false)
		expect(
			DecideRefundRequestSchema.safeParse({
				id: "3",
				decision: "reject",
				note: "Outside the policy",
			}).data
		).toEqual({ id: 3, decision: "reject", note: "Outside the policy" })
	})

	it("needs the settlement reference", () => {
		expect(SettleRefundRequestSchema.safeParse({ id: 3, settlementReference: "  " }).success).toBe(
			false
		)
		expect(
			SettleRefundRequestSchema.safeParse({ id: 3, settlementReference: " LBP-000123 " }).data
				?.settlementReference
		).toBe("LBP-000123")
	})
})
