import {
	EXPEDITE_DATE_STATUS_LABELS,
	type BookingStatus,
	type ExpediteDate,
	type ExpediteQueueRequest,
	type ExpediteSlot,
} from "@repo/contracts"

import { canAccess, isClientAccess, type AccessProfile } from "@/features/dashboard/lib/access"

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

/**
 * RON-297: what /book/expedite shows. Clients get the form; staff who decide
 * requests go to Expedite requests; other staff are told the page is for
 * clients. When the permission lookup failed, the form is shown and the API
 * answers for itself.
 */
export function expediteRequestPageRoute(
	access: AccessProfile & { status?: "loaded" | "error" }
): "client" | "queue" | "staff" {
	if (access.status === "error" || isClientAccess(access)) return "client"
	if (canAccess(access, { requiredPermission: "bookings.expedite:approve" })) return "queue"
	return "staff"
}

/** RON-297: the calendar word for a date, e.g. "Fully booked". */
export function expediteDateLabel(date: Pick<ExpediteDate, "status">): string {
	return EXPEDITE_DATE_STATUS_LABELS[date.status]
}

/**
 * RON-297: the line shown under the date picker for the chosen date. `open`
 * means slots can still be booked normally (the request would be refused).
 */
export function expediteDateHint(
	date: Pick<ExpediteDate, "status" | "requestable" | "openSlotCount">,
	rules: { enabled: boolean; maxDaysAhead: number }
): { tone: "ok" | "open" | "blocked"; message: string } {
	if (date.status === "available") {
		const slots = date.openSlotCount === 1 ? "1 open slot" : `${date.openSlotCount} open slots`
		return {
			tone: "open",
			message: `This date still has ${slots}. Book one of them normally instead of sending an expedite request.`,
		}
	}
	if (date.status === "past") return { tone: "blocked", message: "Choose today or a later date." }
	if (date.status === "too_far") {
		const days = rules.maxDaysAhead === 1 ? "1 day" : `${rules.maxDaysAhead} days`
		return { tone: "blocked", message: `Expedite requests can be sent up to ${days} ahead.` }
	}
	if (!rules.enabled || !date.requestable) {
		return { tone: "blocked", message: "Expedite requests are not being accepted right now." }
	}
	const why: Record<string, string> = {
		fully_booked: "Every slot on this date is fully booked.",
		too_soon: "The slots left on this date start too soon to book normally.",
		closed: "The station is closed for this service on this date.",
		no_slots: "No schedule has been published for this date.",
	}
	return {
		tone: "ok",
		message: `${why[date.status] ?? "This date is unavailable."} You can ask BOQ to fit you in.`,
	}
}

/** RON-297: normal booking, opened on the chosen Service, Location and date. */
export function bookNormallyHref(serviceId: number, locationId: number, date: string): string {
	const params = new URLSearchParams({
		serviceId: String(serviceId),
		locationId: String(locationId),
		date,
	})
	return `/book?${params.toString()}`
}

/** RON-297: the staff queue's query string, leaving out filters that are not set. */
export function expediteQueueSearch(filter: ExpediteQueueRequest): string {
	const params = new URLSearchParams({ status: filter.status })
	if (filter.serviceId !== undefined) params.set("serviceId", String(filter.serviceId))
	if (filter.locationId !== undefined) params.set("locationId", String(filter.locationId))
	if (filter.dateFrom) params.set("dateFrom", filter.dateFrom)
	if (filter.dateTo) params.set("dateTo", filter.dateTo)
	return params.toString()
}

/**
 * RON-297: the booking wizard's starting point from `/book` search params
 * (see `bookNormallyHref`), or null when they are missing or malformed.
 */
export function bookingWizardStart(
	params: Record<string, string | string[] | undefined>
): { serviceId: number; locationId: number; date: string } | null {
	const one = (value: string | string[] | undefined) =>
		typeof value === "string" ? value : undefined
	const serviceId = Number(one(params.serviceId))
	const locationId = Number(one(params.locationId))
	const date = one(params.date)
	if (!Number.isInteger(serviceId) || serviceId <= 0) return null
	if (!Number.isInteger(locationId) || locationId <= 0) return null
	if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
	return { serviceId, locationId, date }
}
