import type { SalesReportFilters } from "@repo/contracts"

import { NATIONWIDE_SCOPE } from "@/common/scope/scope-match"

import { salesRow, SalesTotals, type SalesPayment } from "./sales-report-rules"

const filters: SalesReportFilters = { dateFrom: "2026-11-01", dateTo: "2026-11-30" }
const payment: SalesPayment = {
	paymentId: 1,
	bookingId: 1,
	receivedAt: "2026-11-25T09:30:00.000Z",
	adjustedAt: null,
	receiptNumber: "QSPS-R-001",
	referenceNumber: "QSPS-B-001",
	client: "Test client",
	channel: "onsite",
	cashier: "Test cashier",
	transactionNumber: null,
	isSimulated: false,
	totalCentavos: 401,
	convenienceFeeCentavos: 100,
	section: "collection",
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

	it("keeps every received payment collected and subtracts the adjustments settled in the range", () => {
		const totals = new SalesTotals()
		for (const input of [
			payment,
			{
				...payment,
				paymentId: 4,
				channel: "online",
				totalCentavos: 500,
				convenienceFeeCentavos: 0,
			},
			{
				...payment,
				paymentId: 2,
				section: "refund" as const,
				adjustedAt: "2026-11-26T02:00:00.000Z",
			},
			{
				...payment,
				paymentId: 3,
				section: "forfeiture" as const,
				adjustedAt: "2026-11-27T02:00:00.000Z",
			},
		]) {
			const row = salesRow(input, items, filters, NATIONWIDE_SCOPE)
			if (!row) throw new Error("Expected a matching payment")
			totals.add(row)
		}
		expect(totals.collected).toEqual({
			count: 2,
			feeCentavos: 801,
			convenienceFeeCentavos: 100,
			totalCentavos: 901,
		})
		expect(totals.refunds).toMatchObject({ count: 1, totalCentavos: 401 })
		expect(totals.forfeitures).toMatchObject({ count: 1, totalCentavos: 401 })
		expect(totals.net).toEqual({
			count: 2,
			feeCentavos: 199,
			convenienceFeeCentavos: -100,
			totalCentavos: 99,
		})
		expect(totals.channelSubtotals).toMatchObject([
			{ channel: "online", count: 1, totalCentavos: 500 },
			{ channel: "onsite", count: 1, totalCentavos: 401 },
		])
	})
})
