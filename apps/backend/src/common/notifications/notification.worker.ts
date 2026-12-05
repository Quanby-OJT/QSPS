import { Inject, Injectable, Logger } from "@nestjs/common"
import { Cron, CronExpression } from "@nestjs/schedule"
import { and, asc, eq, inArray, lte } from "drizzle-orm"

import type { MailMessage } from "@repo/auth"
import { createSmsSender, normalizeSmsNumber, smsDestinationKey } from "@repo/auth/sms"
import { deviceTokens, notifications, users } from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { PdfService } from "@/common/pdf/pdf.service"
import { ReceiptService } from "@/modules/v1/payments/receipts.service"

import { EMAIL_SENDER, type EmailSender } from "./email-sender.token"
import { renderNotification, renderPushNotification } from "./notification-templates"
import { SMS_EVENT_TEXT, type NotificationTemplate } from "./notification.service"
import { PUSH_SENDER, type PushMessage, type PushSender } from "./push/push-sender"

const MAX_ATTEMPTS = 5
const BATCH_SIZE = 20

/** Templates that carry the e-Receipt PDF. */
const RECEIPT_TEMPLATES = new Set(["payment_received", "payment_received_review"])

export function nextAttempt(now: Date, attempts: number): Date {
	return new Date(now.getTime() + Math.min(60, 2 ** (attempts - 1)) * 60_000)
}

/**
 * Why a send failed, safe to log: an error code (`ECONNECTION`, `EENVELOPE`…)
 * or the error's name. Never the message, which can quote the recipient
 * address back from the SMTP server.
 */
function failureReason(error: unknown): string {
	if (error instanceof Error) {
		const code = (error as { code?: unknown }).code
		return typeof code === "string" && code.length > 0 ? code : error.name
	}
	return "unknown"
}

/** What a push carries for the app to open the right screen (MOB-5). Strings only. */
export function pushData(
	template: string,
	payload: Record<string, unknown>
): Record<string, string> {
	const data: Record<string, string> = { template }
	if (typeof payload.referenceNumber === "string") data.referenceNumber = payload.referenceNumber
	if (typeof payload.bookingId === "number") data.bookingId = String(payload.bookingId)
	if (typeof payload.paymentId === "number") data.paymentId = String(payload.paymentId)
	return data
}

/**
 * The outbox worker (NTF-1, NTF-2, MOB-5). Every minute it sends due emails,
 * SMS and pushes one at a time: each row is locked with `FOR UPDATE SKIP
 * LOCKED`, so two instances never send the same row. A failed send is retried
 * 1, 2, 4 and 8 minutes later and marked `failed` on the fifth attempt. An SMS
 * whose number changed or was turned off since it was queued is marked
 * `failed` unsent, and so is a push to a client with no phone registered any
 * more (push turned off, or signed out). A push goes to every phone the client
 * registered; a token the push service rejects is deleted. With a per-user
 * sender (`PUSH_PROVIDER=socket`) a push is emitted once to the client's
 * connected apps instead, and is marked `failed` when none is connected.
 */
@Injectable()
export class NotificationWorker {
	private readonly logger = new Logger(NotificationWorker.name)
	private running = false

	constructor(
		@Inject(EMAIL_SENDER) private readonly sender: EmailSender,
		private readonly receipts: ReceiptService,
		private readonly pdf: PdfService,
		@Inject(PUSH_SENDER) private readonly push: PushSender
	) {}

	@Cron(CronExpression.EVERY_MINUTE)
	async run(): Promise<void> {
		if (this.running) return

		this.running = true

		try {
			for (let i = 0; i < BATCH_SIZE; i++) {
				if (!(await this.processOne())) break
			}
		} finally {
			this.running = false
		}
	}

	async processOne(now = new Date()): Promise<boolean> {
		return db.transaction(async tx => {
			const [row] = await tx
				.select()
				.from(notifications)
				.where(
					and(
						inArray(notifications.channel, ["email", "sms", "push"]),
						eq(notifications.status, "queued"),
						lte(notifications.nextAttemptAt, now)
					)
				)
				.orderBy(asc(notifications.nextAttemptAt), asc(notifications.id))
				.limit(1)
				.for("update", { skipLocked: true })

			if (!row) return false

			const attempts = row.attempts + 1

			try {
				const [user] = await tx
					.select({
						email: users.email,
						mobile: users.mobile,
						mobileVerifiedAt: users.mobileVerifiedAt,
						smsEnabled: users.smsNotificationsEnabled,
					})
					.from(users)
					.where(eq(users.id, row.userId))

				if (!user) {
					throw new Error("Notification recipient not found")
				}

				// ADM-10: staff emails name a change request instead of a Booking.
				const changeRequestId = row.payload.changeRequestId
				const referenceNumber =
					typeof changeRequestId === "number" ? `#${changeRequestId}` : row.payload.referenceNumber
				const referenceLabel =
					typeof changeRequestId === "number" ? "Change request" : "Booking reference"

				if (typeof referenceNumber !== "string") {
					throw new Error("Missing booking reference")
				}

				if (row.channel === "push") {
					const phones = await tx
						.select({ id: deviceTokens.id, token: deviceTokens.token })
						.from(deviceTokens)
						.where(eq(deviceTokens.userId, row.userId))

					if (phones.length === 0) {
						await tx
							.update(notifications)
							.set({ status: "failed", attempts })
							.where(eq(notifications.id, row.id))
						return true
					}

					const message: PushMessage = {
						...renderPushNotification(row.template, referenceNumber),
						data: pushData(row.template, row.payload),
					}

					// Socket.IO: one emit to the client's connected apps. Not
					// connected counts like no phone registered: failed, not
					// retried; the client sees the change when the app opens.
					if (this.push.sendToUser) {
						const result = await this.push.sendToUser(row.userId, message)
						await tx
							.update(notifications)
							.set({ status: result === "sent" ? "sent" : "failed", attempts })
							.where(eq(notifications.id, row.id))
						return true
					}

					let delivered = 0
					let lastError: unknown
					const invalid: number[] = []
					for (const phone of phones) {
						try {
							if ((await this.push.send(phone.token, message)) === "invalid") {
								invalid.push(phone.id)
							} else {
								delivered++
							}
						} catch (error) {
							lastError = error
						}
					}

					if (invalid.length > 0) {
						await tx.delete(deviceTokens).where(inArray(deviceTokens.id, invalid))
					}
					// Nothing reached any phone and at least one send may work
					// later: retry. A phone that did get it is not sent it twice.
					if (delivered === 0 && lastError !== undefined) throw lastError

					await tx
						.update(notifications)
						.set({ status: delivered > 0 ? "sent" : "failed", attempts })
						.where(eq(notifications.id, row.id))
					return true
				}

				if (row.channel === "sms") {
					const mobile = user.mobile ? normalizeSmsNumber(user.mobile) : null
					if (
						!mobile ||
						!user.mobileVerifiedAt ||
						!user.smsEnabled ||
						row.payload.destinationKey !==
							smsDestinationKey(process.env.BETTER_AUTH_SECRET ?? "", mobile)
					) {
						await tx
							.update(notifications)
							.set({ status: "failed", attempts })
							.where(eq(notifications.id, row.id))
						return true
					}
					const event = SMS_EVENT_TEXT[row.template as NotificationTemplate]
					if (!event) throw new Error("Unsupported SMS template")
					await createSmsSender().send(mobile, `${event}. Reference: ${referenceNumber}`)
					await tx
						.update(notifications)
						.set({ status: "sent", attempts })
						.where(eq(notifications.id, row.id))
					return true
				}

				const message: MailMessage = {
					to: user.email,
					...renderNotification(row.template, referenceNumber, referenceLabel),
				}

				if (RECEIPT_TEMPLATES.has(row.template)) {
					const paymentId = row.payload.paymentId

					if (typeof paymentId !== "number") {
						throw new Error("Missing payment ID")
					}

					const receipt = await this.receipts.renderForOwner(paymentId, row.userId)

					const attachments: NonNullable<MailMessage["attachments"]> = [
						{
							filename: receipt.fileName,
							content: receipt.pdf,
							contentType: "application/pdf",
						},
					]

					// The booking QR only goes with a Booking that is paid.
					if (row.template === "payment_received") {
						const qr = await this.pdf.qrPng(referenceNumber)

						attachments.push({
							filename: "booking-qr.png",
							content: qr,
							contentType: "image/png",
						})
					}

					message.attachments = attachments
				}

				await this.sender.send(message)
			} catch (error) {
				const failed = attempts >= MAX_ATTEMPTS

				await tx
					.update(notifications)
					.set({
						attempts,
						status: failed ? "failed" : "queued",
						nextAttemptAt: nextAttempt(now, attempts),
					})
					.where(eq(notifications.id, row.id))

				this.logger.warn(
					`Notification ${row.id} delivery attempt ${attempts} failed (${failureReason(error)})${
						failed ? "; giving up" : ""
					}`
				)

				return true
			}

			await tx
				.update(notifications)
				.set({
					status: "sent",
					attempts,
				})
				.where(eq(notifications.id, row.id))

			return true
		})
	}
}
