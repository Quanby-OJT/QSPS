import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, desc, eq, inArray, or } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type {
	BookingStatus,
	CancelAndRequestRefundInput,
	DecideRefundRequestInput,
	FileRefundRequestInput,
	ListRefundRequestsInput,
	RefundRequest,
	RefundRequestActionResult,
	RefundRequestList,
	SettleRefundRequestInput,
} from "@repo/contracts"
import { bookingItems, bookings, payments, receipts, refundRequests, users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { NotificationService } from "@/common/notifications/notification.service"
import { PolicyService } from "@/common/policy/policy.service"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import { NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"
import { displayEmail } from "@/common/users/placeholder-email"

import { BookingService, type Transaction } from "../bookings/bookings.service"
import {
	clientCancelRefundMessage,
	clientCancelRefundRefusal,
	refundableCentavos,
} from "../bookings/client-cancel-refund"
import { visibleToCashier } from "./cashier-scope"
import { PaymentService } from "./payments.service"

const AUDIT_DOMAIN_PAYMENTS = "payments"
const MS_PER_DAY = 24 * 60 * 60 * 1000

/** The most requests one list shows, newest first. */
const LIST_LIMIT = 200

/** Requests still waiting for someone: at most one per Payment (unique index). */
const OPEN_STATUSES = ["requested", "approved"] as const

const NOT_FOUND_MESSAGE = "Refund request not found"

/** Postgres refused a duplicate (the one-open-request-per-Payment index). */
function isUniqueViolation(error: unknown): boolean {
	const code = (value: unknown) =>
		typeof value === "object" && value !== null && "code" in value
			? (value as { code?: unknown }).code
			: undefined
	return (
		code(error) === "23505" ||
		(typeof error === "object" &&
			error !== null &&
			code((error as { cause?: unknown }).cause) === "23505")
	)
}

/**
 * Refund and forfeiture requests (PAY-7, TOR VIII.3, PRD D13). QSPS records
 * the request, who decided it and the reference of the refund; the money
 * itself moves outside the system.
 *
 * - A refund is filed against a `paid` Booking inside the
 *   `payment.refund_window_days` Policy: the Booking becomes
 *   `refund_requested`. Approved, then settled with a reference: the Booking
 *   and its Payment become `refunded` and the client is notified. Rejected:
 *   the Booking is `paid` again.
 * - RON-298: a refund may also be filed against a `cancelled` Booking whose
 *   Payment succeeded (a paid Booking cancelled by staff), same window. The
 *   Booking stays `cancelled` (its places were released at cancel) while the
 *   request waits; settled, it becomes `refunded`; rejected, it stays
 *   `cancelled`. Refused when the Booking was never paid or its Payment
 *   already has an open or settled request.
 * - A forfeiture is filed against a `paid` Booking whose items are all
 *   `no_show`, with `payment.forfeit_on_no_show` on. Approved: the Booking
 *   becomes `forfeited` and the client is notified.
 * - A refund opened from a payment exception (PAY-6) is about money that was
 *   never applied to its Booking: settling it refunds that Payment and leaves
 *   the Booking as it is.
 *
 * Segregation of duties: the person who filed a request may not approve,
 * reject or settle it (403, audited). Scope (ADM-2): payments staff work by
 * Location, like the cashier (PAY-4); outside it the request answers 404 and
 * the denial is audited. Booking changes go through BookingService and the
 * Payment change through PaymentService (DOMAIN-MODEL.md section 6).
 */
@Injectable()
export class RefundRequestService {
	constructor(
		private readonly auditService: AuditService,
		private readonly bookingService: BookingService,
		private readonly paymentService: PaymentService,
		private readonly policyService: PolicyService
	) {}

	async list(
		input: ListRefundRequestsInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<RefundRequestList> {
		const client = alias(users, "refund_client")
		const requester = alias(users, "refund_requester")
		const decider = alias(users, "refund_decider")
		const settler = alias(users, "refund_settler")
		const rows = await db
			.select({
				id: refundRequests.id,
				kind: refundRequests.kind,
				status: refundRequests.status,
				bookingId: refundRequests.bookingId,
				referenceNumber: bookings.referenceNumber,
				bookingStatus: bookings.status,
				clientId: bookings.clientId,
				clientName: client.name,
				clientEmail: client.email,
				paymentId: refundRequests.paymentId,
				amountCentavos: payments.amountCentavos,
				convenienceFeeCentavos: payments.convenienceFeeCentavos,
				paymentNeedsReview: payments.needsReview,
				includeConvenienceFee: refundRequests.includeConvenienceFee,
				reason: refundRequests.reason,
				requestedBy: refundRequests.requestedBy,
				requestedByName: requester.name,
				createdAt: refundRequests.createdAt,
				decidedByName: decider.name,
				decidedAt: refundRequests.decidedAt,
				decisionNote: refundRequests.decisionNote,
				settlementReference: refundRequests.settlementReference,
				settledByName: settler.name,
				settledAt: refundRequests.settledAt,
			})
			.from(refundRequests)
			.innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
			.innerJoin(client, eq(client.id, bookings.clientId))
			.innerJoin(requester, eq(requester.id, refundRequests.requestedBy))
			.leftJoin(decider, eq(decider.id, refundRequests.decidedBy))
			.leftJoin(settler, eq(settler.id, refundRequests.settledBy))
			.leftJoin(payments, eq(payments.id, refundRequests.paymentId))
			.where(input.status ? eq(refundRequests.status, input.status) : undefined)
			.orderBy(desc(refundRequests.createdAt), desc(refundRequests.id))
			.limit(LIST_LIMIT)
		if (rows.length === 0) return { requests: [] }

		const bookingIds = [...new Set(rows.map(row => row.bookingId))]
		const items = await db
			.select({ bookingId: bookingItems.bookingId, locationId: bookingItems.locationId })
			.from(bookingItems)
			.where(inArray(bookingItems.bookingId, bookingIds))

		const requests: RefundRequest[] = rows
			.filter(row =>
				visibleToCashier(
					items.filter(item => item.bookingId === row.bookingId),
					scope
				)
			)
			.map(({ requestedBy, paymentNeedsReview, clientId, convenienceFeeCentavos, ...row }) => ({
				...row,
				clientEmail: displayEmail(row.clientEmail),
				amountCentavos: row.amountCentavos ?? null,
				// RON-299: the convenience fee is not refunded unless staff chose to
				// include it (RON-300), or the money was never applied to the Booking
				// (PAY-6).
				refundCentavos:
					row.amountCentavos === null
						? null
						: paymentNeedsReview === true
							? row.amountCentavos
							: refundableCentavos(
									{
										amountCentavos: row.amountCentavos,
										convenienceFeeCentavos: convenienceFeeCentavos ?? 0,
									},
									{ includeConvenienceFee: row.includeConvenienceFee }
								),
				fromPaymentException: paymentNeedsReview === true,
				filedByClient: requestedBy === clientId,
				requestedByYou: requestedBy === actorId,
			}))
		return { requests }
	}

	/** File a refund or forfeiture against a paid (or paid, then cancelled) Booking (`payments.refunds:request`). */
	async file(
		input: Omit<FileRefundRequestInput, "includeConvenienceFee"> & {
			includeConvenienceFee?: boolean
		},
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<RefundRequestActionResult> {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to file a request" })
		// RON-300: refunding the convenience fee is an exception to the booking
		// terms, so it needs a reason (the schema also asks for one).
		const wantsConvenienceFee = input.kind === "refund" && input.includeConvenienceFee === true
		if (wantsConvenienceFee && (input.reason ?? "").trim().length < 3) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Say why the convenience fee is refunded too.",
			})
		}

		const [booking] = await db
			.select({ id: bookings.id })
			.from(bookings)
			.where(eq(bookings.referenceNumber, input.referenceNumber))
			.limit(1)
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: "No booking has that Reference Number" })
		}
		await this.assertInScope(booking.id, actorId, scope, {
			type: "booking",
			id: booking.id,
			notFoundMessage: "No booking has that Reference Number",
		})

		// Read once, outside the transaction: a Policy read may go to Redis.
		const [windowDays, forfeitOnNoShow] = await Promise.all([
			this.policyService.get("payment.refund_window_days"),
			this.policyService.get("payment.forfeit_on_no_show"),
		])

		try {
			return await db.transaction(async tx => {
				const [locked] = await tx
					.select({ id: bookings.id, status: bookings.status })
					.from(bookings)
					.where(eq(bookings.id, booking.id))
					.for("update")
				// A forfeiture may also be filed on a completed Booking (all no-show, checked below).
				const forfeitable = input.kind === "forfeiture" && locked?.status === "completed"
				// RON-298: a paid Booking that was then cancelled (staff override)
				// keeps its money; it may be refunded and stays cancelled meanwhile.
				const cancelledAfterPayment = input.kind === "refund" && locked?.status === "cancelled"
				if (!locked || (locked.status !== "paid" && !forfeitable && !cancelledAfterPayment)) {
					throw new ORPCError("CONFLICT", {
						message: `Only a paid booking (or a paid booking that was cancelled) can be refunded, or forfeited (a completed one can be forfeited when every service was a no-show). This booking is ${(locked?.status ?? "missing").replaceAll("_", " ")}.`,
					})
				}

				// The Payment that paid the Booking. A flagged one (PAY-6) is handled
				// from Payment exceptions instead.
				const [payment] = await tx
					.select({
						id: payments.id,
						amountCentavos: payments.amountCentavos,
						convenienceFeeCentavos: payments.convenienceFeeCentavos,
						createdAt: payments.createdAt,
						updatedAt: payments.updatedAt,
						issuedAt: receipts.issuedAt,
					})
					.from(payments)
					.leftJoin(receipts, eq(receipts.paymentId, payments.id))
					.where(
						and(
							eq(payments.bookingId, booking.id),
							eq(payments.status, "succeeded"),
							eq(payments.needsReview, false)
						)
					)
					.orderBy(desc(payments.id))
					.limit(1)
				if (!payment) {
					throw new ORPCError("CONFLICT", {
						message: cancelledAfterPayment
							? "This booking was cancelled before it was paid, so there is nothing to refund."
							: "This booking has no payment to refund.",
					})
				}

				const [existing] = await tx
					.select({ id: refundRequests.id, status: refundRequests.status })
					.from(refundRequests)
					.where(
						and(
							eq(refundRequests.bookingId, booking.id),
							// Any open request on the Booking, or this Payment already refunded.
							or(
								inArray(refundRequests.status, [...OPEN_STATUSES]),
								and(eq(refundRequests.status, "settled"), eq(refundRequests.paymentId, payment.id))
							)
						)
					)
					.limit(1)
				if (existing) {
					throw new ORPCError("CONFLICT", {
						message:
							existing.status === "settled"
								? "This booking's payment was already refunded."
								: "A refund or forfeiture is already open for this booking.",
					})
				}

				if (input.kind === "refund") {
					// The window runs from when the money arrived: the receipt's time,
					// or the Payment's for one without a receipt (legacy, MIG-3).
					const paidAt = payment.issuedAt ?? payment.updatedAt
					if (now.getTime() > paidAt.getTime() + windowDays * MS_PER_DAY) {
						throw new ORPCError("CONFLICT", {
							message: `The refund window has passed: a refund must be filed within ${windowDays} days of payment (Policy payment.refund_window_days).`,
						})
					}
				} else {
					if (!forfeitOnNoShow) {
						throw new ORPCError("CONFLICT", {
							message: "Forfeiture is turned off (Policy payment.forfeit_on_no_show).",
						})
					}
					await this.assertAllNoShow(tx, booking.id)
				}

				// RON-300: nothing to include when the payment had no convenience fee.
				const includeConvenienceFee = wantsConvenienceFee && payment.convenienceFeeCentavos > 0
				const refundCentavos =
					input.kind === "refund" ? refundableCentavos(payment, { includeConvenienceFee }) : null
				const [request] = await tx
					.insert(refundRequests)
					.values({
						bookingId: booking.id,
						paymentId: payment.id,
						kind: input.kind,
						status: "requested",
						reason: input.reason,
						includeConvenienceFee,
						requestedBy: actorId,
						createdAt: now,
						updatedAt: now,
					})
					.returning({ id: refundRequests.id })
				if (!request) {
					throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The request was not saved" })
				}

				let bookingStatus: BookingStatus = locked.status
				if (input.kind === "refund" && !cancelledAfterPayment) {
					await this.bookingService.moveForRefund(tx, booking.id, "refund_requested", {
						actorId,
						refundRequestId: request.id,
						now,
					})
					bookingStatus = "refund_requested"
				}

				// The reason is free text and may name the client: kept on the row, not in the log.
				await this.auditService.record(
					{
						domain: AUDIT_DOMAIN_PAYMENTS,
						action: "refund.request",
						actorId,
						targetType: "refund_request",
						targetId: String(request.id),
						oldValue: null,
						newValue: {
							id: request.id,
							kind: input.kind,
							status: "requested",
							bookingId: booking.id,
							paymentId: payment.id,
							...(input.kind === "refund" ? { includeConvenienceFee, refundCentavos } : {}),
						},
					},
					tx
				)
				return { id: request.id, status: "requested" as const, bookingStatus }
			})
		} catch (error) {
			if (isUniqueViolation(error)) {
				throw new ORPCError("CONFLICT", {
					message: "A refund or forfeiture is already open for this booking.",
				})
			}
			throw error
		}
	}

	/**
	 * RON-299: the client cancels their own paid Booking and asks for its
	 * service fees back (`bookings.own:cancel`). In one transaction the
	 * Booking is cancelled (`client_cancelled`, places released) and a refund
	 * request filed by the client is opened; it then goes through approval
	 * and settlement like any other (RON-298: the Booking stays cancelled
	 * until settled, then is refunded; rejected, it stays cancelled).
	 *
	 * Refused (409) by `clientCancelRefundRefusal`: not paid, a service not
	 * `booked`, the earliest appointment closer than
	 * `booking.client_cancel_min_hours_before`, outside
	 * `payment.refund_window_days`, or a refund already open or settled.
	 * Someone else's Booking answers like a missing one (404), audited as
	 * denied. The client is notified that the request was received.
	 */
	async cancelOwnAndRequest(
		input: CancelAndRequestRefundInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<RefundRequestActionResult> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to cancel a booking" })
		}
		// Read once, outside the transaction: a Policy read may go to Redis.
		const policy = await this.bookingService.clientCancelRefundPolicy()
		const reason =
			input.reason && input.reason.length > 0 ? input.reason : "Cancelled by the client online"

		let outcome: { denied: "not_owner" | "not_found" } | { result: RefundRequestActionResult }
		try {
			outcome = await db.transaction(async tx => {
				const [locked] = await tx
					.select({ id: bookings.id, clientId: bookings.clientId })
					.from(bookings)
					.where(eq(bookings.id, input.bookingId))
					.for("update")
				if (!locked || locked.clientId !== actorId) {
					return { denied: locked ? ("not_owner" as const) : ("not_found" as const) }
				}

				const state = await this.bookingService.loadClientCancelRefundState(tx, locked.id)
				const refusal = clientCancelRefundRefusal({
					status: state.status,
					itemStatuses: state.itemStatuses,
					earliestStartsAt: state.earliestStartsAt,
					paidAt: state.payment?.paidAt ?? null,
					hasOpenOrSettledRefund: state.hasOpenOrSettledRefund,
					...policy,
					now,
				})
				if (refusal !== null || !state.payment) {
					throw new ORPCError("CONFLICT", {
						message: clientCancelRefundMessage(refusal ?? "no_payment", policy),
					})
				}

				await this.bookingService.cancelPaidForClientRefund(tx, locked.id, { actorId, now })

				const [request] = await tx
					.insert(refundRequests)
					.values({
						bookingId: locked.id,
						paymentId: state.payment.id,
						kind: "refund",
						status: "requested",
						reason,
						requestedBy: actorId,
						createdAt: now,
						updatedAt: now,
					})
					.returning({ id: refundRequests.id })
				if (!request) {
					throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The request was not saved" })
				}

				// The reason is free text: kept on the row, not in the log.
				await this.auditService.record(
					{
						domain: AUDIT_DOMAIN_PAYMENTS,
						action: "refund.request",
						actorId,
						targetType: "refund_request",
						targetId: String(request.id),
						oldValue: null,
						newValue: {
							id: request.id,
							kind: "refund",
							status: "requested",
							bookingId: locked.id,
							paymentId: state.payment.id,
							filedByClient: true,
							refundCentavos: state.payment.refundCentavos,
						},
					},
					tx
				)
				await NotificationService.enqueue(
					tx,
					locked.id,
					"refund_requested",
					`refund_request:${request.id}:requested`,
					{ refundRequestId: request.id }
				)
				return {
					result: {
						id: request.id,
						status: "requested" as const,
						bookingStatus: "cancelled" as const,
					},
				}
			})
		} catch (error) {
			if (isUniqueViolation(error)) {
				throw new ORPCError("CONFLICT", {
					message: clientCancelRefundMessage("refund_exists", policy),
				})
			}
			throw error
		}

		if ("denied" in outcome) {
			await this.auditService.record({
				domain: "bookings",
				action: "booking.cancel_and_refund",
				outcome: "denied",
				actorId,
				targetType: "booking",
				targetId: String(input.bookingId),
				reason: outcome.denied,
			})
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}
		return outcome.result
	}

	/** Approve or reject (`payments.refunds:approve`), never by the person who filed it. */
	async decide(
		input: DecideRefundRequestInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<RefundRequestActionResult> {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to decide requests" })
		const action = input.decision === "approve" ? "refund.approve" : "refund.reject"
		await this.loadForDecision(input.id, actorId, action, scope)
		const forfeitOnNoShow =
			input.decision === "approve"
				? await this.policyService.get("payment.forfeit_on_no_show")
				: false

		return db.transaction(async tx => {
			const request = await this.lockRequest(tx, input.id)
			if (request.status !== "requested") {
				throw new ORPCError("CONFLICT", { message: `This request was already ${request.status}.` })
			}
			const fromException = await this.fromPaymentException(tx, request.paymentId)
			const note = input.note && input.note.length > 0 ? input.note : null

			if (input.decision === "approve") {
				if (request.kind === "forfeiture") {
					// The rule may have changed since it was filed.
					if (!forfeitOnNoShow) {
						throw new ORPCError("CONFLICT", {
							message: "Forfeiture is turned off (Policy payment.forfeit_on_no_show).",
						})
					}
					await this.assertAllNoShow(tx, request.bookingId)
					await this.bookingService.moveForRefund(tx, request.bookingId, "forfeited", {
						actorId,
						refundRequestId: request.id,
						now,
					})
					await NotificationService.enqueue(
						tx,
						request.bookingId,
						"booking_forfeited",
						`refund_request:${request.id}:forfeited`,
						{ refundRequestId: request.id }
					)
				}
			} else if (
				request.kind === "refund" &&
				!fromException &&
				(await this.bookingStatus(tx, request.bookingId)) !== "cancelled"
			) {
				// The refund will not happen: the Booking is paid again. A cancelled
				// one (RON-298) stays cancelled: its places were already released.
				await this.bookingService.moveForRefund(tx, request.bookingId, "paid", {
					actorId,
					refundRequestId: request.id,
					now,
				})
			}

			const status = input.decision === "approve" ? "approved" : "rejected"
			await tx
				.update(refundRequests)
				.set({ status, decidedBy: actorId, decidedAt: now, decisionNote: note, updatedAt: now })
				.where(eq(refundRequests.id, request.id))
			// RON-299, RON-300: the client hears the decision on a refund, whoever
			// filed it. A rejection's reason is shown on their booking.
			if (request.kind === "refund") {
				await NotificationService.enqueue(
					tx,
					request.bookingId,
					status === "approved" ? "refund_approved" : "refund_rejected",
					`refund_request:${request.id}:${status}`,
					{ refundRequestId: request.id }
				)
			}
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_PAYMENTS,
					action,
					actorId,
					targetType: "refund_request",
					targetId: String(request.id),
					oldValue: { status: request.status },
					newValue: { status, kind: request.kind, bookingId: request.bookingId },
				},
				tx
			)
			return {
				id: request.id,
				status,
				bookingStatus: await this.bookingStatus(tx, request.bookingId),
			}
		})
	}

	/** Record that an approved refund was paid out, with its reference. */
	async settle(
		input: SettleRefundRequestInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<RefundRequestActionResult> {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to settle refunds" })
		await this.loadForDecision(input.id, actorId, "refund.settle", scope)

		return db.transaction(async tx => {
			const request = await this.lockRequest(tx, input.id)
			if (request.kind !== "refund") {
				throw new ORPCError("CONFLICT", { message: "A forfeiture has nothing to settle." })
			}
			if (request.status !== "approved") {
				throw new ORPCError("CONFLICT", {
					message:
						request.status === "requested"
							? "Approve this refund before marking it settled."
							: `This request was already ${request.status}.`,
				})
			}
			if (request.paymentId === null) {
				throw new ORPCError("CONFLICT", { message: "This request has no payment to refund." })
			}
			const fromException = await this.fromPaymentException(tx, request.paymentId)

			await this.paymentService.markRefunded(tx, request.paymentId, {
				actorId,
				refundRequestId: request.id,
				now,
			})
			if (!fromException) {
				await this.bookingService.moveForRefund(tx, request.bookingId, "refunded", {
					actorId,
					refundRequestId: request.id,
					now,
				})
			}
			await tx
				.update(refundRequests)
				.set({
					status: "settled",
					settlementReference: input.settlementReference,
					settledBy: actorId,
					settledAt: now,
					updatedAt: now,
				})
				.where(eq(refundRequests.id, request.id))
			await NotificationService.enqueue(
				tx,
				request.bookingId,
				"refund_settled",
				`refund_request:${request.id}:settled`,
				{ refundRequestId: request.id, paymentId: request.paymentId }
			)
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_PAYMENTS,
					action: "refund.settle",
					actorId,
					targetType: "refund_request",
					targetId: String(request.id),
					oldValue: { status: request.status },
					newValue: {
						status: "settled",
						bookingId: request.bookingId,
						paymentId: request.paymentId,
						settlementReference: input.settlementReference,
					},
				},
				tx
			)
			return {
				id: request.id,
				status: "settled" as const,
				bookingStatus: await this.bookingStatus(tx, request.bookingId),
			}
		})
	}

	/**
	 * Find the request, apply Scope, and refuse the person who filed it
	 * (segregation of duties). Denials are audited outside any transaction:
	 * nothing changed, and the request is about to fail.
	 */
	private async loadForDecision(
		id: number,
		actorId: string,
		action: "refund.approve" | "refund.reject" | "refund.settle",
		scope: ResolvedScope
	): Promise<void> {
		const [request] = await db
			.select({ bookingId: refundRequests.bookingId, requestedBy: refundRequests.requestedBy })
			.from(refundRequests)
			.where(eq(refundRequests.id, id))
			.limit(1)
		if (!request) throw new ORPCError("NOT_FOUND", { message: NOT_FOUND_MESSAGE })
		await this.assertInScope(request.bookingId, actorId, scope, {
			type: "refund_request",
			id,
			notFoundMessage: NOT_FOUND_MESSAGE,
		})
		if (request.requestedBy === actorId) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_PAYMENTS,
				action,
				outcome: "denied",
				actorId,
				targetType: "refund_request",
				targetId: String(id),
				reason: "segregation_of_duties",
			})
			throw new ORPCError("FORBIDDEN", {
				message: "You filed this request, so another approver must decide and settle it.",
			})
		}
	}

	private async assertInScope(
		bookingId: number,
		actorId: string,
		scope: ResolvedScope,
		target: { type: string; id: number; notFoundMessage: string }
	): Promise<void> {
		const items = await db
			.select({ locationId: bookingItems.locationId })
			.from(bookingItems)
			.where(eq(bookingItems.bookingId, bookingId))
		if (!visibleToCashier(items, scope)) {
			await denyOutsideScope(this.auditService, actorId, target)
		}
	}

	private async lockRequest(tx: Transaction, id: number) {
		const [request] = await tx
			.select({
				id: refundRequests.id,
				bookingId: refundRequests.bookingId,
				paymentId: refundRequests.paymentId,
				kind: refundRequests.kind,
				status: refundRequests.status,
			})
			.from(refundRequests)
			.where(eq(refundRequests.id, id))
			.for("update")
		if (!request) throw new ORPCError("NOT_FOUND", { message: NOT_FOUND_MESSAGE })
		return request
	}

	/** A Payment flagged by PAY-6 never paid its Booking, so the Booking is left alone. */
	private async fromPaymentException(tx: Transaction, paymentId: number | null): Promise<boolean> {
		if (paymentId === null) return false
		const [payment] = await tx
			.select({ needsReview: payments.needsReview })
			.from(payments)
			.where(eq(payments.id, paymentId))
			.limit(1)
		return payment?.needsReview === true
	}

	/** TOR VIII.3: forfeiture applies only when the client missed every service. */
	private async assertAllNoShow(tx: Transaction, bookingId: number): Promise<void> {
		const items = await tx
			.select({ status: bookingItems.status })
			.from(bookingItems)
			.where(eq(bookingItems.bookingId, bookingId))
		if (items.length === 0 || !items.every(item => item.status === "no_show")) {
			throw new ORPCError("CONFLICT", {
				message: "A booking can be forfeited only when every service on it is marked no-show.",
			})
		}
	}

	private async bookingStatus(tx: Transaction, bookingId: number): Promise<BookingStatus> {
		const [booking] = await tx
			.select({ status: bookings.status })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.limit(1)
		if (!booking) throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		return booking.status
	}
}
