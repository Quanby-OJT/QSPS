import type { BookingKind, BookingStatus, ClientBookingStatus } from "@repo/contracts"

/**
 * Booking state machine (DOMAIN-MODEL.md section 5.1).
 *
 *                     ┌── rejected
 *  pending_approval ──┤                        (expedite only)
 *                     └─► pending_payment ─► paid ─► completed
 *                              │              ├─► forfeited
 *                              ▼              └─► refund_requested ─► refunded
 *                          cancelled
 *
 * PAY-7: a rejected Refund Request takes `refund_requested` back to `paid`.
 * RON-298: a settled refund of a paid Booking that was then cancelled (BKG-8
 * override) takes `cancelled` to `refunded`; only `moveForRefund` applies it.
 *
 * Only `BookingService` changes a Booking's status, and only along these arrows.
 */
const TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
	pending_approval: ["pending_payment", "rejected"],
	pending_payment: ["paid", "cancelled"],
	paid: ["completed", "forfeited", "refund_requested"],
	refund_requested: ["refunded", "paid"],
	completed: [],
	cancelled: [],
	rejected: [],
	forfeited: [],
	refunded: [],
}

/** Whether a Booking may move from one status to another. */
export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
	return TRANSITIONS[from].includes(to)
}

/**
 * BKG-8: overrides staff with `bookings.all:override` may apply, with a
 * reason, outside the normal arrows above: reinstate a cancelled Booking (it
 * awaits payment again) and cancel a paid one. Only `BookingService` applies
 * them (`overrideReinstate`, `overrideCancel`).
 */
const OVERRIDE_TRANSITIONS: Partial<Record<BookingStatus, readonly BookingStatus[]>> = {
	cancelled: ["pending_payment"],
	paid: ["cancelled"],
}

/** Whether staff may override a Booking from one status to another (BKG-8). */
export function canOverride(from: BookingStatus, to: BookingStatus): boolean {
	return OVERRIDE_TRANSITIONS[from]?.includes(to) ?? false
}

/** The statuses a Booking can never leave. */
export function isTerminal(status: BookingStatus): boolean {
	return TRANSITIONS[status].length === 0
}

/**
 * The status a new Booking starts in. An expedite request waits for staff
 * approval; every other kind goes straight to awaiting payment.
 */
export function initialStatus(kind: BookingKind): BookingStatus {
	return kind === "expedite" ? "pending_approval" : "pending_payment"
}

/**
 * The client-facing status of a Booking (BKG-4, Annex B, DOMAIN-MODEL.md 5.1):
 * Pending = pending_approval or pending_payment; Paid = paid or completed;
 * Cancelled = cancelled, rejected, forfeited or refunded. `refund_requested`
 * is not listed there: it stays Paid until the refund is settled, since the
 * client's money is still held (to confirm with Sir Sean).
 */
export function toClientBookingStatus(status: BookingStatus): ClientBookingStatus {
	switch (status) {
		case "pending_approval":
		case "pending_payment":
			return "Pending"
		case "paid":
		case "completed":
		case "refund_requested":
			return "Paid"
		case "cancelled":
		case "rejected":
		case "forfeited":
		case "refunded":
			return "Cancelled"
	}
}
