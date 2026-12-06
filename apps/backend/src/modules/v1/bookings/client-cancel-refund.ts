import type { BookingItemStatus, BookingStatus } from "@repo/contracts"

const MS_PER_HOUR = 60 * 60 * 1000
const MS_PER_DAY = 24 * MS_PER_HOUR

/**
 * RON-299: why a client may not cancel their own paid Booking and request a
 * refund, or null when they may. Shared by the booking detail (which shows
 * the button or a "contact BOQ" note) and the endpoint that does it, so both
 * apply the same rule.
 *
 * - `not_paid`: only a `paid` Booking qualifies
 * - `refund_exists`: a refund is already open, or was settled
 * - `no_payment`: no succeeded payment applied to the Booking
 * - `not_booked`: a service was checked in or processed already
 * - `too_late`: the earliest appointment is closer than
 *   `booking.client_cancel_min_hours_before`
 * - `window_passed`: the payment is older than `payment.refund_window_days`
 */
export type ClientCancelRefundRefusal =
	| "not_paid"
	| "refund_exists"
	| "no_payment"
	| "not_booked"
	| "too_late"
	| "window_passed"

export interface ClientCancelRefundFacts {
	status: BookingStatus
	itemStatuses: readonly BookingItemStatus[]
	/** The earliest appointment of the Booking's items. */
	earliestStartsAt: Date | null
	/** When the money arrived (receipt time, else the payment's), or null when none succeeded. */
	paidAt: Date | null
	hasOpenOrSettledRefund: boolean
	minHoursBefore: number
	refundWindowDays: number
	now: Date
}

export function clientCancelRefundRefusal(
	facts: ClientCancelRefundFacts
): ClientCancelRefundRefusal | null {
	if (facts.hasOpenOrSettledRefund) return "refund_exists"
	if (facts.status !== "paid") return "not_paid"
	if (facts.paidAt === null) return "no_payment"
	if (facts.itemStatuses.length === 0 || facts.itemStatuses.some(status => status !== "booked")) {
		return "not_booked"
	}
	if (
		facts.earliestStartsAt === null ||
		facts.earliestStartsAt.getTime() - facts.now.getTime() < facts.minHoursBefore * MS_PER_HOUR
	) {
		return "too_late"
	}
	if (facts.now.getTime() > facts.paidAt.getTime() + facts.refundWindowDays * MS_PER_DAY) {
		return "window_passed"
	}
	return null
}

/** The message the endpoint answers with (409) for each refusal. */
export function clientCancelRefundMessage(
	refusal: ClientCancelRefundRefusal,
	policy: { minHoursBefore: number; refundWindowDays: number }
): string {
	switch (refusal) {
		case "not_paid":
			return "Only a paid booking can be cancelled for a refund."
		case "refund_exists":
			return "A refund for this booking is already in progress or was completed."
		case "no_payment":
			return "This booking has no payment that can be refunded. Please contact BOQ."
		case "not_booked":
			return "A service of this booking has already been checked in or processed, so it cannot be cancelled online. Please contact BOQ."
		case "too_late":
			return `Bookings can be cancelled for a refund only up to ${policy.minHoursBefore} hours before the appointment. Please contact BOQ.`
		case "window_passed":
			return `The refund window has passed: a refund must be requested within ${policy.refundWindowDays} days of payment. Please contact BOQ.`
	}
}

/**
 * What a refund gives back: the service fees. The convenience fee is not
 * refunded, unless staff chose to include it (RON-300; never on a request the
 * client filed).
 */
export function refundableCentavos(
	payment: { amountCentavos: number; convenienceFeeCentavos: number },
	options: { includeConvenienceFee?: boolean } = {}
): number {
	if (options.includeConvenienceFee) return payment.amountCentavos
	return Math.max(payment.amountCentavos - payment.convenienceFeeCentavos, 0)
}
