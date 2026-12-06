import { oc } from "@orpc/contract"

import { CancelAndRequestRefundSchema } from "../bookings/bookings.schema.js"
import {
	DecideRefundRequestSchema,
	FileRefundRequestSchema,
	ListRefundRequestsSchema,
	RefundRequestActionResultSchema,
	RefundRequestListSchema,
	SettleRefundRequestSchema,
} from "./refund-requests.schema.js"

/**
 * Refund and forfeiture requests (PAY-7). Filing needs
 * `payments.refunds:request`; approving, rejecting and settling need
 * `payments.refunds:approve`, and the person who filed a request may not
 * decide it. Only Bookings with an item at a Location in the caller's Scope.
 */
export const refundRequestsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/refund-requests",
			summary: "List refund and forfeiture requests",
			description:
				"Newest first, optionally one status. Needs payments.transactions:read; only Bookings in the caller's Scope.",
			tags: ["Payments"],
		})
		.input(ListRefundRequestsSchema)
		.output(RefundRequestListSchema),
	file: oc
		.route({
			method: "POST",
			path: "/refund-requests",
			summary: "File a refund or forfeiture",
			description:
				"Against a paid Booking, by Reference Number. A refund must be inside the payment.refund_window_days Policy and moves the Booking to refund_requested; a forfeiture needs payment.forfeit_on_no_show on and every item no_show. Needs payments.refunds:request. Audited.",
			tags: ["Payments"],
		})
		.input(FileRefundRequestSchema)
		.output(RefundRequestActionResultSchema),
	cancelOwnAndRequest: oc
		.route({
			method: "POST",
			path: "/bookings/{bookingId}/cancel-and-refund",
			summary: "Cancel your own paid booking and request a refund",
			description:
				"RON-299. In one transaction: cancels a paid Booking the caller owns (reason client_cancelled, slot places released) and files a refund request filed by the client for the service fees (the convenience fee is not refunded). Refused (409) unless every service is still booked, the earliest appointment is at least booking.client_cancel_min_hours_before hours away, the payment is inside payment.refund_window_days, and no refund is open or settled. Someone else's Booking answers 404 (audited). Send an Idempotency-Key. Requires bookings.own:cancel. Audited; the client is notified.",
			tags: ["Bookings", "Payments"],
		})
		.input(CancelAndRequestRefundSchema)
		.output(RefundRequestActionResultSchema),
	decide: oc
		.route({
			method: "POST",
			path: "/refund-requests/{id}/decide",
			summary: "Approve or reject a refund or forfeiture",
			description:
				"Needs payments.refunds:approve; refused (403, audited) for the user who filed it. An approved forfeiture makes the Booking forfeited; a rejected refund gives the Booking back (paid). Audited.",
			tags: ["Payments"],
		})
		.input(DecideRefundRequestSchema)
		.output(RefundRequestActionResultSchema),
	settle: oc
		.route({
			method: "POST",
			path: "/refund-requests/{id}/settle",
			summary: "Mark an approved refund settled",
			description:
				"Records the reference of the refund paid outside QSPS. The Booking and the Payment become refunded and the client is notified. Needs payments.refunds:approve; refused for the user who filed it. Audited.",
			tags: ["Payments"],
		})
		.input(SettleRefundRequestSchema)
		.output(RefundRequestActionResultSchema),
}
