import type { BookingStatus, ExpediteSlot } from "@repo/contracts"

/** Same as MIN_EXPEDITE_REASON_LENGTH in @repo/contracts. */
export const MIN_REASON_LENGTH = 10

/** What a client or staff member sees for an expedite request's Booking status (BKG-6). */
export function expediteStatusLabel(status: BookingStatus): string {
	switch (status) {
		case "pending_approval":
			return "Waiting for approval"
		case "pending_payment":
			return "Approved: awaiting payment"
		case "paid":
		case "completed":
		case "refund_requested":
			return "Approved and paid"
		case "rejected":
			return "Rejected"
		case "cancelled":
		case "forfeited":
		case "refunded":
			return "Cancelled"
	}
}

/** Badge look for a status: waiting stands out, a refusal reads as one. */
export function expediteStatusVariant(
	status: BookingStatus
): "default" | "secondary" | "destructive" | "outline" {
	if (status === "pending_approval") return "default"
	if (status === "rejected") return "destructive"
	if (status === "pending_payment" || status === "paid" || status === "completed") {
		return "secondary"
	}
	return "outline"
}

/** "3 places left", "1 place left", or that approving goes over capacity. */
export function expediteSlotLabel(slot: Pick<ExpediteSlot, "remaining" | "capacity">): string {
	if (slot.remaining > 0) {
		return `${slot.remaining} ${slot.remaining === 1 ? "place" : "places"} left`
	}
	return `Full (${slot.capacity}): approving adds one over capacity`
}

/** Whether the new-request form can be sent, before the API's own checks. */
export function canSendExpediteRequest(draft: {
	serviceId: number | null
	locationId: number | null
	requestedDate: string
	reason: string
	uploading: boolean
}): boolean {
	return (
		draft.serviceId !== null &&
		draft.locationId !== null &&
		/^\d{4}-\d{2}-\d{2}$/.test(draft.requestedDate) &&
		draft.reason.trim().length >= MIN_REASON_LENGTH &&
		!draft.uploading
	)
}
