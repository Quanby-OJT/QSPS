import type { CollectionTotals } from "@repo/contracts"

/** One onsite collection, as a closed day counts it. */
export interface CollectedPayment {
	tenderType: "cash" | "card" | "check" | null
	amountCentavos: number
}

/** Totals by tender. A payment without a tender (should not happen onsite) counts as cash. */
export function totalsOf(payments: readonly CollectedPayment[]): CollectionTotals {
	const totals: CollectionTotals = {
		receiptCount: payments.length,
		cashCentavos: 0,
		cardCentavos: 0,
		checkCentavos: 0,
		totalCentavos: 0,
	}
	for (const payment of payments) {
		if (payment.tenderType === "card") totals.cardCentavos += payment.amountCentavos
		else if (payment.tenderType === "check") totals.checkCentavos += payment.amountCentavos
		else totals.cashCentavos += payment.amountCentavos
		totals.totalCentavos += payment.amountCentavos
	}
	return totals
}

function addDays(date: string, days: number): string {
	const next = new Date(`${date}T00:00:00Z`)
	next.setUTCDate(next.getUTCDate() + days)
	return next.toISOString().slice(0, 10)
}

/**
 * The next working day after a Manila date: Saturday and Sunday are skipped.
 * Holidays are not known to QSPS yet, so they count as working days.
 */
export function nextWorkingDay(date: string): string {
	let next = addDays(date, 1)
	for (;;) {
		const weekday = new Date(`${next}T00:00:00Z`).getUTCDay()
		if (weekday !== 0 && weekday !== 6) return next
		next = addDays(next, 1)
	}
}

/**
 * A day of collections is overdue once it is still open after the next
 * working day (PAY-10): collected Friday, it must be closed by Monday.
 */
export function isOverdue(businessDate: string, today: string): boolean {
	return today > nextWorkingDay(businessDate)
}
