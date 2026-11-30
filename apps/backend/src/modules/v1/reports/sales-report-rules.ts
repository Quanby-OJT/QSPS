import type { SalesReportFilters, SalesReportRow, SalesReportTotals } from "@repo/contracts"

import { inScope, type ResolvedScope } from "@/common/scope/scope-match"

import { allocatePayment } from "./report-aggregation"

type Item = {
	itemId: number
	locationId: number
	serviceCategoryId: number
	feeCentavos: number
	serviceName: string
}

export type SalesPayment = Omit<SalesReportRow, "feeCentavos" | "services" | "section"> & {
	bookingId: number
	refunded: boolean
	forfeited: boolean
}

export function salesRow(
	payment: SalesPayment,
	items: Item[],
	filters: SalesReportFilters,
	scope: ResolvedScope
): SalesReportRow | undefined {
	const visible = items.filter(
		item =>
			inScope(scope, item) &&
			(filters.locationId === undefined || filters.locationId === item.locationId) &&
			(filters.serviceCategoryId === undefined ||
				filters.serviceCategoryId === item.serviceCategoryId)
	)
	if (visible.length === 0) return undefined

	// Allocate the two money components independently before applying Scope or filters.
	// A viewer who can see one line of a mixed booking receives only that line's share.
	const { bookingId, refunded, forfeited, totalCentavos, convenienceFeeCentavos, ...details } =
		payment
	const allocationRows = items.map(item => ({
		paymentId: payment.paymentId,
		bookingId,
		itemId: item.itemId,
		feeCentavos: item.feeCentavos,
	}))
	const fees = allocatePayment(
		allocationRows.map(item => ({
			...item,
			amountCentavos: totalCentavos - convenienceFeeCentavos,
		}))
	)
	const convenienceFees = allocatePayment(
		allocationRows.map(item => ({
			...item,
			amountCentavos: convenienceFeeCentavos,
		}))
	)
	const fee = visible.reduce((sum, item) => sum + (fees.get(item.itemId) ?? 0), 0)
	const convenienceFee = visible.reduce(
		(sum, item) => sum + (convenienceFees.get(item.itemId) ?? 0),
		0
	)

	return {
		...details,
		feeCentavos: fee,
		convenienceFeeCentavos: convenienceFee,
		totalCentavos: fee + convenienceFee,
		services: visible.map(item => item.serviceName),
		section: refunded ? "refund" : forfeited ? "forfeiture" : "collection",
	}
}

function emptyTotals(): SalesReportTotals {
	return { feeCentavos: 0, convenienceFeeCentavos: 0, totalCentavos: 0, count: 0 }
}

function add(totals: SalesReportTotals, row: SalesReportRow) {
	totals.count++
	totals.feeCentavos += row.feeCentavos
	totals.convenienceFeeCentavos += row.convenienceFeeCentavos
	totals.totalCentavos += row.totalCentavos
}

export class SalesTotals {
	readonly net = emptyTotals()
	readonly refunds = emptyTotals()
	readonly forfeitures = emptyTotals()
	private readonly channels = new Map<string, SalesReportTotals>()

	add(row: SalesReportRow) {
		if (row.section !== "collection") {
			add(row.section === "refund" ? this.refunds : this.forfeitures, row)
			return
		}
		add(this.net, row)
		let subtotal = this.channels.get(row.channel)
		if (!subtotal) {
			subtotal = emptyTotals()
			this.channels.set(row.channel, subtotal)
		}
		add(subtotal, row)
	}

	get channelSubtotals() {
		return [...this.channels]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([channel, totals]) => ({ channel, ...totals }))
	}
}
