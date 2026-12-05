import { Logger } from "@nestjs/common"

import { createSmsSender, smsDestinationKey } from "@repo/auth/sms"

import { db } from "@/common/database/database.client"
import type { PdfService } from "@/common/pdf/pdf.service"
import type { ReceiptService } from "@/modules/v1/payments/receipts.service"

import type { EmailSender } from "./email-sender.token"
import { NotificationWorker, pushData } from "./notification.worker"
import type { PushSender } from "./push/push-sender"

jest.mock("@/common/database/database.client", () => ({ db: { transaction: jest.fn() } }))
jest.mock("@/modules/v1/payments/receipts.service", () => ({ ReceiptService: jest.fn() }))
jest.mock("@/common/pdf/pdf.service", () => ({ PdfService: jest.fn() }))
jest.mock("@repo/auth/sms", () => ({
	...jest.requireActual("@repo/auth/sms"),
	createSmsSender: jest.fn(),
}))

describe("NotificationWorker", () => {
	const now = new Date("2026-11-23T00:00:00Z")
	const send = jest.fn()
	const renderForOwner = jest.fn()
	const qrPng = jest.fn()
	const pushSend = jest.fn()
	const worker = new NotificationWorker(
		{ send } as EmailSender,
		{ renderForOwner } as unknown as ReceiptService,
		{ qrPng } as unknown as PdfService,
		{ send: pushSend } as PushSender
	)
	const row = {
		id: 1,
		userId: "client-1",
		template: "payment_received",
		attempts: 0,
		payload: { paymentId: 20, referenceNumber: "QSPS-261123-ABC123" },
	}
	let warn: jest.SpyInstance

	function transaction(
		rows: unknown[],
		recipient: Record<string, unknown> = { email: "client@example.test" }
	) {
		const lock = jest.fn().mockResolvedValue(rows)
		const set = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue([]) })
		const select = jest
			.fn()
			.mockReturnValueOnce({
				from: () => ({ where: () => ({ orderBy: () => ({ limit: () => ({ for: lock }) }) }) }),
			})
			.mockReturnValueOnce({
				from: () => ({ where: () => Promise.resolve([recipient]) }),
			})
		const tx = { select, update: () => ({ set }) }
		;(db.transaction as jest.Mock).mockImplementation(async callback => callback(tx))
		return { lock, set }
	}

	beforeEach(() => {
		jest.resetAllMocks()
		send.mockResolvedValue(undefined)
		renderForOwner.mockResolvedValue({ fileName: "receipt.pdf", pdf: Buffer.from("PDF") })
		qrPng.mockResolvedValue(Buffer.from("QR"))
		warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)
	})

	afterEach(() => warn.mockRestore())

	it("locks a due row and sends the receipt and booking QR to its owner", async () => {
		const { lock, set } = transaction([row])
		await expect(worker.processOne(now)).resolves.toBe(true)
		expect(lock).toHaveBeenCalledWith("update", { skipLocked: true })
		expect(renderForOwner).toHaveBeenCalledWith(20, "client-1")
		expect(qrPng).toHaveBeenCalledWith("QSPS-261123-ABC123")
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "client@example.test",
				attachments: [
					{ filename: "receipt.pdf", content: Buffer.from("PDF"), contentType: "application/pdf" },
					{ filename: "booking-qr.png", content: Buffer.from("QR"), contentType: "image/png" },
				],
			})
		)
		expect(set).toHaveBeenCalledWith({ status: "sent", attempts: 1 })
	})

	it("sends the receipt without the booking QR for a payment under review (D7)", async () => {
		const { set } = transaction([{ ...row, template: "payment_received_review" }])
		await expect(worker.processOne(now)).resolves.toBe(true)
		expect(qrPng).not.toHaveBeenCalled()
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({
				attachments: [
					{ filename: "receipt.pdf", content: Buffer.from("PDF"), contentType: "application/pdf" },
				],
			})
		)
		expect(set).toHaveBeenCalledWith({ status: "sent", attempts: 1 })
	})

	it("retries failure with increasing delay and logs the reason without the address", async () => {
		const { set } = transaction([{ ...row, attempts: 2 }])
		send.mockRejectedValue(
			Object.assign(new Error("550 <client@example.test> rejected"), { code: "EENVELOPE" })
		)
		await expect(worker.processOne(now)).resolves.toBe(true)
		expect(set).toHaveBeenCalledWith({
			status: "queued",
			attempts: 3,
			nextAttemptAt: new Date(now.getTime() + 240_000),
		})
		expect(warn).toHaveBeenCalledWith(expect.stringContaining("EENVELOPE"))
		expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("client@example.test"))
	})

	it("marks the fifth failed delivery terminal", async () => {
		const { set } = transaction([{ ...row, attempts: 4 }])
		send.mockRejectedValue(new Error("SMTP unavailable"))
		await expect(worker.processOne(now)).resolves.toBe(true)
		expect(set).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", attempts: 5 }))
	})

	it("delivers an SMS to the verified, still opted-in destination without a PDF or other personal data", async () => {
		const mobile = "+639123456789"
		const sender = jest.fn().mockResolvedValue(undefined)
		;(createSmsSender as jest.Mock).mockReturnValue({ send: sender })
		const { set } = transaction(
			[
				{
					...row,
					channel: "sms",
					payload: {
						referenceNumber: "QSPS-261123-ABC123",
						destinationKey: smsDestinationKey(process.env.BETTER_AUTH_SECRET ?? "", mobile),
					},
				},
			],
			{ mobile, mobileVerifiedAt: now, smsEnabled: true }
		)
		await expect(worker.processOne(now)).resolves.toBe(true)
		expect(sender).toHaveBeenCalledWith(mobile, "Payment received. Reference: QSPS-261123-ABC123")
		expect(send).not.toHaveBeenCalled()
		expect(renderForOwner).not.toHaveBeenCalled()
		expect(set).toHaveBeenCalledWith({ status: "sent", attempts: 1 })
	})

	it("retries a failed SMS and marks the fifth failure terminal", async () => {
		const mobile = "+639123456789"
		const sender = jest.fn().mockRejectedValue(new Error("Provider unavailable"))
		;(createSmsSender as jest.Mock).mockReturnValue({ send: sender })
		const sms = {
			...row,
			channel: "sms",
			payload: {
				referenceNumber: "QSPS-261123-ABC123",
				destinationKey: smsDestinationKey(process.env.BETTER_AUTH_SECRET ?? "", mobile),
			},
		}
		const recipient = { mobile, mobileVerifiedAt: now, smsEnabled: true }
		let { set } = transaction([sms], recipient)
		await worker.processOne(now)
		expect(set).toHaveBeenCalledWith({
			status: "queued",
			attempts: 1,
			nextAttemptAt: new Date(now.getTime() + 60_000),
		})
		;({ set } = transaction([{ ...sms, attempts: 4 }], recipient))
		await worker.processOne(now)
		expect(set).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", attempts: 5 }))
	})

	it("does not send a queued SMS after opt-out or number change", async () => {
		const original = "+639123456789"
		const recipient = { mobile: "+639123456780", mobileVerifiedAt: now, smsEnabled: true }
		const sms = {
			...row,
			channel: "sms",
			payload: {
				referenceNumber: "QSPS-261123-ABC123",
				destinationKey: smsDestinationKey(process.env.BETTER_AUTH_SECRET ?? "", original),
			},
		}
		const { set } = transaction([sms], recipient)
		await worker.processOne(now)
		expect(createSmsSender).not.toHaveBeenCalled()
		expect(set).toHaveBeenCalledWith({ status: "failed", attempts: 1 })
	})

	describe("push (MOB-5)", () => {
		const push = {
			...row,
			channel: "push",
			payload: { bookingId: 41, paymentId: 20, referenceNumber: "QSPS-261123-ABC123" },
		}

		/** A due push row, its recipient, then the phones registered to them. */
		function pushTransaction(rows: unknown[], phones: { id: number; token: string }[]) {
			const lock = jest.fn().mockResolvedValue(rows)
			const set = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue([]) })
			const deleteWhere = jest.fn().mockResolvedValue([])
			const select = jest
				.fn()
				.mockReturnValueOnce({
					from: () => ({ where: () => ({ orderBy: () => ({ limit: () => ({ for: lock }) }) }) }),
				})
				.mockReturnValueOnce({
					from: () => ({ where: () => Promise.resolve([{ email: "client@example.test" }]) }),
				})
				.mockReturnValueOnce({ from: () => ({ where: () => Promise.resolve(phones) }) })
			const tx = {
				select,
				update: () => ({ set }),
				delete: jest.fn(() => ({ where: deleteWhere })),
			}
			;(db.transaction as jest.Mock).mockImplementation(async callback => callback(tx))
			return { set, tx, deleteWhere }
		}

		it("sends to every registered phone with the event and Reference Number only", async () => {
			pushSend.mockResolvedValue("sent")
			const { set, tx } = pushTransaction(
				[push],
				[
					{ id: 1, token: "token-phone-1" },
					{ id: 2, token: "token-phone-2" },
				]
			)
			await expect(worker.processOne(now)).resolves.toBe(true)
			const message = {
				title: "Payment received",
				body: "We received your payment. Your e-Receipt is ready. Reference: QSPS-261123-ABC123",
				data: {
					template: "payment_received",
					referenceNumber: "QSPS-261123-ABC123",
					bookingId: "41",
					paymentId: "20",
				},
			}
			expect(pushSend).toHaveBeenNthCalledWith(1, "token-phone-1", message)
			expect(pushSend).toHaveBeenNthCalledWith(2, "token-phone-2", message)
			expect(send).not.toHaveBeenCalled()
			expect(renderForOwner).not.toHaveBeenCalled()
			expect(tx.delete).not.toHaveBeenCalled()
			expect(set).toHaveBeenCalledWith({ status: "sent", attempts: 1 })
		})

		it("removes a token the push service rejects and still delivers to the others", async () => {
			pushSend.mockResolvedValueOnce("invalid").mockResolvedValueOnce("sent")
			const { set, tx } = pushTransaction(
				[push],
				[
					{ id: 1, token: "token-dead" },
					{ id: 2, token: "token-live" },
				]
			)
			await worker.processOne(now)
			expect(tx.delete).toHaveBeenCalledTimes(1)
			expect(set).toHaveBeenCalledWith({ status: "sent", attempts: 1 })
		})

		it("marks the push failed when every token was rejected", async () => {
			pushSend.mockResolvedValue("invalid")
			const { set, tx } = pushTransaction([push], [{ id: 1, token: "token-dead" }])
			await worker.processOne(now)
			expect(tx.delete).toHaveBeenCalledTimes(1)
			expect(set).toHaveBeenCalledWith({ status: "failed", attempts: 1 })
		})

		it("does not send after the client turned push off or signed out (no phone left)", async () => {
			const { set } = pushTransaction([push], [])
			await worker.processOne(now)
			expect(pushSend).not.toHaveBeenCalled()
			expect(set).toHaveBeenCalledWith({ status: "failed", attempts: 1 })
		})

		it("retries when no phone got it and the service may accept it later", async () => {
			pushSend.mockRejectedValue(new Error("Push service declined the message (UNAVAILABLE)"))
			const { set } = pushTransaction([push], [{ id: 1, token: "token-phone-1" }])
			await worker.processOne(now)
			expect(set).toHaveBeenCalledWith({
				status: "queued",
				attempts: 1,
				nextAttemptAt: new Date(now.getTime() + 60_000),
			})
			expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("token-phone-1"))
		})

		it("does not resend to a phone that got it when another phone failed", async () => {
			pushSend.mockResolvedValueOnce("sent").mockRejectedValueOnce(new Error("UNAVAILABLE"))
			const { set } = pushTransaction(
				[push],
				[
					{ id: 1, token: "token-phone-1" },
					{ id: 2, token: "token-phone-2" },
				]
			)
			await worker.processOne(now)
			expect(set).toHaveBeenCalledWith({ status: "sent", attempts: 1 })
		})

		it("puts only strings in the data the app reads", () => {
			expect(pushData("booking_confirmed", { bookingId: 7, referenceNumber: "QSPS-1" })).toEqual({
				template: "booking_confirmed",
				bookingId: "7",
				referenceNumber: "QSPS-1",
			})
		})

		describe("over Socket.IO (a per-user sender)", () => {
			const sendToUser = jest.fn()
			const socketWorker = new NotificationWorker(
				{ send } as EmailSender,
				{ renderForOwner } as unknown as ReceiptService,
				{ qrPng } as unknown as PdfService,
				{ send: pushSend, sendToUser } as PushSender
			)

			it("emits once to the client, not per token, with the deep-link data", async () => {
				sendToUser.mockResolvedValue("sent")
				const { set, tx } = pushTransaction(
					[push],
					[
						{ id: 1, token: "socket:install-1" },
						{ id: 2, token: "socket:install-2" },
					]
				)
				await expect(socketWorker.processOne(now)).resolves.toBe(true)
				expect(sendToUser).toHaveBeenCalledTimes(1)
				expect(sendToUser).toHaveBeenCalledWith("client-1", {
					title: "Payment received",
					body: `We received your payment. Your e-Receipt is ready. Reference: ${push.payload.referenceNumber}`,
					data: {
						template: "payment_received",
						referenceNumber: push.payload.referenceNumber,
						bookingId: "41",
						paymentId: "20",
					},
				})
				expect(pushSend).not.toHaveBeenCalled()
				expect(tx.delete).not.toHaveBeenCalled()
				expect(set).toHaveBeenCalledWith({ status: "sent", attempts: 1 })
			})

			it("marks the push failed, without retry, when no app is connected", async () => {
				sendToUser.mockResolvedValue("offline")
				const { set } = pushTransaction([push], [{ id: 1, token: "socket:install-1" }])
				await socketWorker.processOne(now)
				expect(set).toHaveBeenCalledWith({ status: "failed", attempts: 1 })
			})

			it("still sends nothing after the client turned push off (no phone left)", async () => {
				const { set } = pushTransaction([push], [])
				await socketWorker.processOne(now)
				expect(sendToUser).not.toHaveBeenCalled()
				expect(set).toHaveBeenCalledWith({ status: "failed", attempts: 1 })
			})
		})
	})

	it("does not send email when no due row is available", async () => {
		const { set } = transaction([])
		await expect(worker.processOne(now)).resolves.toBe(false)
		expect(send).not.toHaveBeenCalled()
		expect(set).not.toHaveBeenCalled()
	})
})
