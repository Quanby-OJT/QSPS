import type { StaffBooking, StaffBookingItem, StaffSlot } from "@repo/contracts"

/** Same as MIN_STAFF_REASON_LENGTH in @repo/contracts. */
export const MIN_STAFF_REASON_LENGTH = 5

const STATUS_LABELS: Record<StaffBooking["status"], string> = {
	pending_approval: "Awaiting approval",
	pending_payment: "Awaiting payment",
	paid: "Paid",
	completed: "Completed",
	cancelled: "Cancelled",
	rejected: "Rejected",
	forfeited: "Forfeited",
	refund_requested: "Refund requested",
	refunded: "Refunded",
}

/** The Booking's own status, as staff see it (BKG-8). */
export function staffBookingStatusLabel(status: StaffBooking["status"]): string {
	return STATUS_LABELS[status]
}

export function staffBookingStatusVariant(
	status: StaffBooking["status"]
): "default" | "secondary" | "destructive" | "outline" {
	if (status === "paid" || status === "completed") return "default"
	if (status === "pending_payment" || status === "pending_approval") return "secondary"
	if (status === "cancelled" || status === "rejected" || status === "forfeited") {
		return "destructive"
	}
	return "outline"
}

/** Staff can move a service that is still booked, on a Booking awaiting payment or paid. */
export function canStaffReschedule(
	booking: Pick<StaffBooking, "status">,
	item: Pick<StaffBookingItem, "status">
): boolean {
	return (
		(booking.status === "pending_payment" || booking.status === "paid") && item.status === "booked"
	)
}

/** Override: only a cancelled Booking can be reinstated. */
export function canReinstate(booking: Pick<StaffBooking, "status">): boolean {
	return booking.status === "cancelled"
}

/** Override: only a paid Booking whose services are all still booked can be cancelled. */
export function canOverrideCancel(booking: Pick<StaffBooking, "status" | "items">): boolean {
	return booking.status === "paid" && booking.items.every(item => item.status === "booked")
}

/**
 * Override (RON-292): only a Booking still waiting for payment can be marked
 * paid by hand. The API refuses anything else (an already paid Booking gets 409).
 */
export function canMarkPaid(booking: Pick<StaffBooking, "status">): boolean {
	return booking.status === "pending_payment"
}

/** Whether a typed reason is long enough to send. */
export function reasonReady(reason: string): boolean {
	return reason.trim().length >= MIN_STAFF_REASON_LENGTH
}

/** "3 places left", or why the slot cannot be chosen. */
export function staffSlotLabel(
	slot: Pick<StaffSlot, "assignable" | "remaining" | "capacity">,
	current: boolean
): string {
	if (current) return "Current slot"
	if (slot.assignable) {
		return `${slot.remaining} ${slot.remaining === 1 ? "place" : "places"} left`
	}
	if (slot.remaining <= 0) return `Full (${slot.capacity})`
	return "Not available"
}

/** Why a Booking was cancelled, worded for staff. */
export function staffCancelReasonLabel(reason: StaffBooking["cancelReason"]): string | null {
	switch (reason) {
		case "client_cancelled":
			return "Cancelled by the client"
		case "hold_expired":
			return "Payment hold expired"
		case "no_show":
			return "Missed the onsite payment arrival cutoff"
		case "staff_override":
			return "Cancelled by staff override"
		case null:
			return null
		default:
			return reason
	}
}
