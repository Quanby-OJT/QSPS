import {
	clientCancelRefundMessage,
	clientCancelRefundRefusal,
	refundableCentavos,
	type ClientCancelRefundFacts,
} from "./client-cancel-refund"

describe("client cancel and refund rule (RON-299)", () => {
	const now = new Date("2026-12-06T00:00:00.000Z")
	const hours = (count: number) => new Date(now.getTime() + count * 60 * 60 * 1000)
	const facts = (overrides: Partial<ClientCancelRefundFacts> = {}): ClientCancelRefundFacts => ({
		status: "paid",
		itemStatuses: ["booked", "booked"],
		earliestStartsAt: hours(48),
		paidAt: hours(-24),
		hasOpenOrSettledRefund: false,
		minHoursBefore: 24,
		refundWindowDays: 30,
		now,
		...overrides,
	})

	it("allows a paid booking whose services are all booked, far enough ahead", () => {
		expect(clientCancelRefundRefusal(facts())).toBeNull()
		// Exactly at the notice is still allowed.
		expect(clientCancelRefundRefusal(facts({ earliestStartsAt: hours(24) }))).toBeNull()
	})

	it.each([
		["not_paid", { status: "pending_payment" as const }],
		["refund_exists", { hasOpenOrSettledRefund: true }],
		["no_payment", { paidAt: null }],
		["not_booked", { itemStatuses: ["booked", "checked_in"] as const }],
		["too_late", { earliestStartsAt: hours(23) }],
		["window_passed", { paidAt: hours(-24 * 31) }],
	])("refuses with %s", (refusal, overrides) => {
		expect(clientCancelRefundRefusal(facts(overrides))).toBe(refusal)
	})

	it("names the Policy values in its messages", () => {
		const policy = { minHoursBefore: 48, refundWindowDays: 14 }
		expect(clientCancelRefundMessage("too_late", policy)).toContain("48 hours")
		expect(clientCancelRefundMessage("window_passed", policy)).toContain("14 days")
	})

	it("refunds the service fees, never the convenience fee", () => {
		expect(refundableCentavos({ amountCentavos: 151500, convenienceFeeCentavos: 1500 })).toBe(
			150000
		)
	})
})
