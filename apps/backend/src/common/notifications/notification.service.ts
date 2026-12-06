import { count, eq } from "drizzle-orm"

import { normalizeSmsNumber, smsDestinationKey } from "@repo/auth/sms"
import { bookings, deviceTokens, notifications, users } from "@repo/db/schema"

import { isPlaceholderEmail } from "@/common/users/placeholder-email"
import type { Transaction } from "@/modules/v1/bookings/bookings.service"

export type NotificationTemplate =
	| "booking_confirmed"
	| "payment_received"
	| "payment_received_review"
	| "payment_duplicate_review"
	| "refund_settled"
	| "refund_requested"
	| "refund_approved"
	| "refund_rejected"
	| "booking_forfeited"
	| "booking_cancelled"
	| "booking_rescheduled"
	| "expedite_decision"
	| "booking_reinstated"
	| "assessment_returned"
	| "assessment_rejected"
	| "document_ready"
	| "document_revoked"
	| "document_reissued"
	| StaffNotificationTemplate

/**
 * ADM-10: messages to staff about a held configuration change. They name the
 * change request, not a Booking, and are sent by email only.
 */
export type StaffNotificationTemplate =
	| "change_request_pending"
	| "change_request_approved"
	| "change_request_rejected"

/**
 * Events that also go out by SMS (NTF-2), with the text sent. The message is
 * this text plus the Reference Number, and nothing else personal.
 */
export const SMS_EVENT_TEXT: Partial<Record<NotificationTemplate, string>> = {
	booking_confirmed: "Booking confirmed",
	payment_received: "Payment received",
	booking_cancelled: "Booking cancelled",
	// RON-297: the client hears of an approval or rejection by SMS too.
	expedite_decision: "Expedite request decided",
}

/**
 * The notification outbox (NTF-1, DOMAIN-MODEL.md `notifications`).
 *
 * `enqueue` runs inside the caller's transaction, so a change that rolls back
 * queues nothing. The recipient is the Booking's client (record ownership; no
 * permission key). `dedupe_key` is channel, recipient, template and event id,
 * so enqueuing the same event twice queues one message. Only the outbox worker
 * changes `status`. NTF-2: an SMS is queued beside the email for the events in
 * `SMS_EVENT_TEXT` when the client has a verified number and SMS turned on.
 * MOB-5: a push is queued for every event when the client has at least one
 * phone registered (`device_tokens`); the worker sends it to each of them.
 */
export class NotificationService {
	static async enqueue(
		tx: Transaction,
		bookingId: number,
		template: NotificationTemplate,
		eventId: string,
		payload: Record<string, unknown> = {}
	): Promise<void> {
		const [booking] = await tx
			.select({
				userId: bookings.clientId,
				referenceNumber: bookings.referenceNumber,
				email: users.email,
				mobile: users.mobile,
				mobileVerifiedAt: users.mobileVerifiedAt,
				smsEnabled: users.smsNotificationsEnabled,
			})
			.from(bookings)
			.innerJoin(users, eq(bookings.clientId, users.id))
			.where(eq(bookings.id, bookingId))

		if (!booking) {
			throw new Error("Notification booking not found")
		}

		// PRC-2b: a mobile-only client's placeholder address can never receive mail, so no email is queued.

		if (!isPlaceholderEmail(booking.email)) {
			await tx
				.insert(notifications)
				.values({
					userId: booking.userId,
					channel: "email",
					template,
					payload: {
						...payload,
						bookingId,
						referenceNumber: booking.referenceNumber,
					},
					dedupeKey: JSON.stringify(["email", booking.userId, template, eventId]),
				})
				.onConflictDoNothing({
					target: notifications.dedupeKey,
				})
		}

		const mobile = booking.mobile ? normalizeSmsNumber(booking.mobile) : null
		if (
			booking.smsEnabled &&
			booking.mobileVerifiedAt &&
			mobile &&
			SMS_EVENT_TEXT[template] !== undefined
		) {
			await tx
				.insert(notifications)
				.values({
					userId: booking.userId,
					channel: "sms",
					template,
					payload: {
						bookingId,
						referenceNumber: booking.referenceNumber,
						destinationKey: smsDestinationKey(process.env.BETTER_AUTH_SECRET ?? "", mobile),
					},
					dedupeKey: JSON.stringify(["sms", booking.userId, template, eventId]),
				})
				.onConflictDoNothing({ target: notifications.dedupeKey })
		}

		// MOB-5: only the Reference Number, the Booking id and, for payment
		// events, the payment id travel with a push; the app opens the screen.
		const [phones] = await tx
			.select({ total: count() })
			.from(deviceTokens)
			.where(eq(deviceTokens.userId, booking.userId))
		if (phones && phones.total > 0) {
			await tx
				.insert(notifications)
				.values({
					userId: booking.userId,
					channel: "push",
					template,
					payload: {
						bookingId,
						referenceNumber: booking.referenceNumber,
						...(typeof payload.paymentId === "number" ? { paymentId: payload.paymentId } : {}),
					},
					dedupeKey: JSON.stringify(["push", booking.userId, template, eventId]),
				})
				.onConflictDoNothing({ target: notifications.dedupeKey })
		}
	}

	/**
	 * ADM-10: queue an email to a staff user about a change request, inside the
	 * caller's transaction. The payload carries only the request id; the
	 * message tells them to sign in for the details.
	 */
	static async enqueueForStaff(
		tx: Transaction,
		userId: string,
		template: StaffNotificationTemplate,
		changeRequestId: number
	): Promise<void> {
		const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId))
		if (!user || isPlaceholderEmail(user.email)) return

		await tx
			.insert(notifications)
			.values({
				userId,
				channel: "email",
				template,
				payload: { changeRequestId },
				dedupeKey: JSON.stringify(["email", userId, template, `change_request:${changeRequestId}`]),
			})
			.onConflictDoNothing({ target: notifications.dedupeKey })
	}
}
