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

/** A payment as read for the report, before Scope and filters pick its visible service lines. */
export type SalesPayment = Omit<SalesReportRow, "feeCentavos" | "services"> & {
	bookingId: number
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
	const { bookingId, totalCentavos, convenienceFeeCentavos, ...details } = payment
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

/**
 * RPT-2 (Sir Sean, 1 Dec 2026): every payment received in the range is collected, even if it was
 * refunded or forfeited later, so a closed period never changes. Refunds and forfeitures count in
 * the range they were settled, and net collections subtract them there.
 */
export class SalesTotals {
	readonly collected = emptyTotals()
	readonly refunds = emptyTotals()
	readonly forfeitures = emptyTotals()
	private readonly channels = new Map<string, SalesReportTotals>()

	add(row: SalesReportRow) {
		if (row.section !== "collection") {
			add(row.section === "refund" ? this.refunds : this.forfeitures, row)
			return
		}
		add(this.collected, row)
		let subtotal = this.channels.get(row.channel)
		if (!subtotal) {
			subtotal = emptyTotals()
			this.channels.set(row.channel, subtotal)
		}
		add(subtotal, row)
	}

	/** Collected in the range, less the refunds and forfeitures settled in it. */
	get net(): SalesReportTotals {
		const less = (key: "feeCentavos" | "convenienceFeeCentavos" | "totalCentavos") =>
			this.collected[key] - this.refunds[key] - this.forfeitures[key]
		return {
			count: this.collected.count,
			feeCentavos: less("feeCentavos"),
			convenienceFeeCentavos: less("convenienceFeeCentavos"),
			totalCentavos: less("totalCentavos"),
		}
	}

	get channelSubtotals() {
		return [...this.channels]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([channel, totals]) => ({ channel, ...totals }))
	}
}
