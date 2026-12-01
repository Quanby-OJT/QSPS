import type { SalesReportFilters } from "@repo/contracts"

import { NATIONWIDE_SCOPE } from "@/common/scope/scope-match"

import { salesRow, SalesTotals, type SalesPayment } from "./sales-report-rules"

const filters: SalesReportFilters = { dateFrom: "2026-11-01", dateTo: "2026-11-30" }
const payment: SalesPayment = {
	paymentId: 1,
	bookingId: 1,
	receivedAt: "2026-11-25T09:30:00.000Z",
	receiptNumber: "QSPS-R-001",
	referenceNumber: "QSPS-B-001",
	client: "Test client",
	channel: "onsite",
	cashier: "Test cashier",
	totalCentavos: 401,
	convenienceFeeCentavos: 100,
	refunded: false,
	forfeited: false,
}
const items = [
	{
		itemId: 1,
		locationId: 10,
		serviceCategoryId: 20,
		serviceName: "Bacolod service",
		feeCentavos: 100,
	},
	{
		itemId: 2,
		locationId: 11,
		serviceCategoryId: 21,
		serviceName: "Manila service",
		feeCentavos: 200,
	},
]

describe("sales report rules", () => {
	it("reconciles scoped shares to the nationwide amounts without exposing hidden service lines", () => {
		const nationwide = salesRow(payment, items, filters, NATIONWIDE_SCOPE)
		const bacolod = salesRow(payment, items, filters, {
			nationwide: false,
			entries: [{ locationId: 10, serviceCategoryId: null }],
		})
		const manila = salesRow(payment, items, { ...filters, locationId: 11 }, NATIONWIDE_SCOPE)
		expect(nationwide).toMatchObject({
			feeCentavos: 301,
			convenienceFeeCentavos: 100,
			totalCentavos: 401,
		})
		expect(bacolod).toMatchObject({
			feeCentavos: 100,
			convenienceFeeCentavos: 33,
			totalCentavos: 133,
			services: ["Bacolod service"],
		})
		expect(manila).toMatchObject({
			feeCentavos: 201,
			convenienceFeeCentavos: 67,
			totalCentavos: 268,
			services: ["Manila service"],
		})
	})

	it("requires location, service category and Scope to match the same item", () => {
		expect(
			salesRow(
				payment,
				items,
				{ ...filters, locationId: 10, serviceCategoryId: 21 },
				NATIONWIDE_SCOPE
			)
		).toBeUndefined()
		expect(salesRow(payment, items, filters, { nationwide: false, entries: [] })).toBeUndefined()
	})

	it("excludes refunded and forfeited payments from net and channel subtotals", () => {
		const totals = new SalesTotals()
		for (const input of [
			payment,
			{ ...payment, paymentId: 2, channel: "online", refunded: true },
			{ ...payment, paymentId: 3, forfeited: true },
			{
				...payment,
				paymentId: 4,
				channel: "online",
				totalCentavos: 500,
				convenienceFeeCentavos: 0,
			},
		]) {
			const row = salesRow(input, items, filters, NATIONWIDE_SCOPE)
			if (!row) throw new Error("Expected a matching payment")
			totals.add(row)
		}
		expect(totals.net).toEqual({
			count: 2,
			feeCentavos: 801,
			convenienceFeeCentavos: 100,
			totalCentavos: 901,
		})
		expect(totals.refunds).toMatchObject({ count: 1, totalCentavos: 401 })
		expect(totals.forfeitures).toMatchObject({ count: 1, totalCentavos: 401 })
		expect(totals.channelSubtotals).toMatchObject([
			{ channel: "online", count: 1, totalCentavos: 500 },
			{ channel: "onsite", count: 1, totalCentavos: 401 },
		])
	})
})
