import { z } from "zod"

import { BookingStatusSchema, ReferenceNumberSchema } from "../bookings/bookings.schema.js"

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

const nullableDateField = z
	.union([z.date(), z.string(), z.null()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

/**
 * Refund Requests (PAY-7, TOR VIII.3, PRD D13). QSPS tracks the request and
 * its approval; the money moves outside the system.
 *
 * - `refund`: give the client's money back. Filing it moves the Booking to
 *   `refund_requested`; settling it makes the Booking and Payment `refunded`.
 * - `forfeiture`: BOQ keeps the money after a no-show. Approving it moves
 *   the Booking to `forfeited`; there is nothing to settle.
 */
export const REFUND_REQUEST_KINDS = ["refund", "forfeiture"] as const
export const RefundRequestKindSchema = z.enum(REFUND_REQUEST_KINDS)

/** `requested → approved → settled`, or `rejected` (DOMAIN-MODEL.md `refund_requests`). */
export const REFUND_REQUEST_STATUSES = ["requested", "approved", "settled", "rejected"] as const
export const RefundRequestStatusSchema = z.enum(REFUND_REQUEST_STATUSES)

/** One Refund Request, as payments staff see it. */
export const RefundRequestSchema = z.object({
	id: z.number().int().positive(),
	kind: RefundRequestKindSchema,
	status: RefundRequestStatusSchema,
	bookingId: z.number().int().positive(),
	referenceNumber: ReferenceNumberSchema,
	bookingStatus: BookingStatusSchema,
	clientName: z.string(),
	/** Null when the client has no email (a mobile-only walk-in). */
	clientEmail: z.string().nullable(),
	/** The Payment the money came from. */
	paymentId: z.number().int().positive().nullable(),
	amountCentavos: z.number().int().min(0).nullable(),
	/**
	 * RON-299: what is given back. The service fees: the convenience fee is not
	 * refunded (booking terms) unless staff chose to include it (RON-300). A
	 * payment exception (PAY-6) gives back the whole amount, since that money
	 * was never applied to the Booking.
	 */
	refundCentavos: z.number().int().min(0).nullable(),
	/** RON-299: filed by the client with Cancel and request refund, not by staff. */
	filedByClient: z.boolean(),
	/** RON-300: staff chose to refund the convenience fee too; `refundCentavos` includes it. */
	includeConvenienceFee: z.boolean(),
	/**
	 * True when it was opened from a payment exception (PAY-6): money that
	 * could not be applied. Settling it refunds that Payment only and leaves
	 * the Booking as it is (Sir Sean, 24 Nov).
	 */
	fromPaymentException: z.boolean(),
	reason: z.string(),
	requestedByName: z.string(),
	/** True when the signed-in user filed it: they may not decide it. */
	requestedByYou: z.boolean(),
	createdAt: dateField,
	decidedByName: z.string().nullable(),
	decidedAt: nullableDateField,
	decisionNote: z.string().nullable(),
	settlementReference: z.string().nullable(),
	settledByName: z.string().nullable(),
	settledAt: nullableDateField,
})

export const RefundRequestListSchema = z.object({
	requests: z.array(RefundRequestSchema),
})

export const ListRefundRequestsSchema = z.object({
	/** Only requests in this status; all when left out. */
	status: RefundRequestStatusSchema.optional(),
})

/** File a refund or forfeiture against a paid Booking, or a refund against a paid Booking that was then cancelled (RON-298) (`payments.refunds:request`). */
export const FileRefundRequestSchema = z.object({
	referenceNumber: z.string().trim().toUpperCase().min(1, "Enter the booking's Reference Number"),
	kind: RefundRequestKindSchema,
	/** Why, in staff's words. Kept on the request; not copied to the audit log. */
	reason: z.string().trim().min(3, "Say why").max(1000),
	/**
	 * RON-300: refund the convenience fee too (refunds only; off by default,
	 * since booking terms say it is not refunded). Needs a reason. Nothing
	 * changes when the payment had no convenience fee.
	 */
	includeConvenienceFee: z.boolean().default(false),
})

/** Approve or reject a request (`payments.refunds:approve`, not the person who filed it). */
export const DecideRefundRequestSchema = z
	.object({
		id: z.coerce.number().int().positive(),
		decision: z.enum(["approve", "reject"]),
		/** Required when rejecting: the requester is told why. */
		note: z.string().trim().max(1000).optional(),
	})
	.superRefine((input, ctx) => {
		if (input.decision === "reject" && (input.note ?? "").length < 3) {
			ctx.addIssue({ code: "custom", path: ["note"], message: "Say why it is rejected" })
		}
	})

/** Record that an approved refund was paid out, with its reference. */
export const SettleRefundRequestSchema = z.object({
	id: z.coerce.number().int().positive(),
	/** The bank transfer, check or voucher number of the refund made outside QSPS. */
	settlementReference: z.string().trim().min(1, "Enter the refund's reference").max(100),
})

export const RefundRequestActionResultSchema = z.object({
	id: z.number().int().positive(),
	status: RefundRequestStatusSchema,
	bookingStatus: BookingStatusSchema,
})

export type RefundRequestKind = z.infer<typeof RefundRequestKindSchema>
export type RefundRequestStatus = z.infer<typeof RefundRequestStatusSchema>
export type RefundRequest = z.infer<typeof RefundRequestSchema>
export type RefundRequestList = z.infer<typeof RefundRequestListSchema>
export type ListRefundRequestsInput = z.infer<typeof ListRefundRequestsSchema>
export type FileRefundRequestInput = z.infer<typeof FileRefundRequestSchema>
export type DecideRefundRequestInput = z.infer<typeof DecideRefundRequestSchema>
export type SettleRefundRequestInput = z.infer<typeof SettleRefundRequestSchema>
export type RefundRequestActionResult = z.infer<typeof RefundRequestActionResultSchema>
