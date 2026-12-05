import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, desc, eq, gte, inArray, isNull, ne } from "drizzle-orm"

import type {
	PaymentException,
	PaymentExceptionList,
	PaymentTimeout,
	ResolvePaymentReviewInput,
	ResolvePaymentReviewResult,
} from "@repo/contracts"
import { bookingItems, bookings, payments, receipts, users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import { NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"
import { displayEmail } from "@/common/users/placeholder-email"

import { visibleToCashier } from "./cashier-scope"
import { PaymentService } from "./payments.service"
import { ONSITE_PROVIDER_CODE } from "./providers/payment-provider"
import { transactionNumberOf } from "./transaction-number"

/**
 * RON-285: how far back timed-out payments are listed. Same value as
 * PAYMENT_TIMEOUT_DAYS in @repo/contracts, which backend Jest cannot load.
 */
const PAYMENT_TIMEOUT_DAYS = 7

/** The most exceptions one list shows; staff resolve them from the top. */
const LIST_LIMIT = 200

/**
 * Payment exceptions in the admin portal (PAY-6): succeeded Payments flagged
 * `needs_review` that staff have not resolved yet. A late payment on a
 * cancelled Booking, or a second payment on a paid one.
 *
 * Scope (ADM-2): payments staff work by Location, like the cashier (PAY-4),
 * so an exception is visible when one of its Booking's items is at a
 * Location the caller's Scope covers. Resolving one outside it answers 404
 * and the denial is audited.
 */
@Injectable()
export class PaymentExceptionsService {
	constructor(
		private readonly auditService: AuditService,
		private readonly paymentService: PaymentService
	) {}

	async list(
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<PaymentExceptionList> {
		const exceptions = await this.reviewExceptions(scope)
		const timeouts = await this.timeouts(scope, now)
		return { exceptions, timeouts }
	}

	/** PAY-6: succeeded payments flagged needs_review that nobody resolved yet. */
	private async reviewExceptions(scope: ResolvedScope): Promise<PaymentException[]> {
		const rows = await db
			.select({
				paymentId: payments.id,
				bookingId: payments.bookingId,
				referenceNumber: bookings.referenceNumber,
				bookingStatus: bookings.status,
				clientName: users.name,
				clientEmail: users.email,
				amountCentavos: payments.amountCentavos,
				channelCode: payments.channelCode,
				providerCode: payments.providerCode,
				paidAt: payments.updatedAt,
				receiptNumber: receipts.receiptNumber,
				providerReference: payments.providerReference,
				isSimulated: payments.isSimulated,
			})
			.from(payments)
			.innerJoin(bookings, eq(bookings.id, payments.bookingId))
			.innerJoin(users, eq(users.id, bookings.clientId))
			.leftJoin(receipts, eq(receipts.paymentId, payments.id))
			.where(
				and(
					eq(payments.status, "succeeded"),
					eq(payments.needsReview, true),
					isNull(payments.reviewResolution)
				)
			)
			.orderBy(desc(payments.updatedAt), desc(payments.id))
			.limit(LIST_LIMIT)
		if (rows.length === 0) return []

		const bookingIds = [...new Set(rows.map(row => row.bookingId))]
		const items = await db
			.select({ bookingId: bookingItems.bookingId, locationId: bookingItems.locationId })
			.from(bookingItems)
			.where(inArray(bookingItems.bookingId, bookingIds))
		// A Booking another, unflagged Payment paid makes this one a duplicate.
		const paidBy = await db
			.select({ bookingId: payments.bookingId, id: payments.id })
			.from(payments)
			.where(
				and(
					inArray(payments.bookingId, bookingIds),
					eq(payments.status, "succeeded"),
					eq(payments.needsReview, false)
				)
			)

		const exceptions: PaymentException[] = rows
			.filter(row =>
				visibleToCashier(
					items.filter(item => item.bookingId === row.bookingId),
					scope
				)
			)
			.map(({ providerReference, isSimulated, ...row }) => ({
				...row,
				transactionNumber: transactionNumberOf({
					providerCode: row.providerCode,
					providerReference,
				}),
				isSimulated: isSimulated === true,
				clientEmail: displayEmail(row.clientEmail),
				reason: paidBy.some(paid => paid.bookingId === row.bookingId && paid.id !== row.paymentId)
					? "duplicate"
					: "late_payment",
			}))
		return exceptions
	}

	/**
	 * RON-285 AC4: gateway payments that timed out (expired) recently while
	 * their Booking still waits for payment. Shown beside the exceptions; no
	 * money moved, so there is nothing to resolve and the client may retry.
	 */
	private async timeouts(scope: ResolvedScope, now: Date): Promise<PaymentTimeout[]> {
		const since = new Date(now.getTime() - PAYMENT_TIMEOUT_DAYS * 24 * 60 * 60_000)
		const rows = await db
			.select({
				paymentId: payments.id,
				bookingId: payments.bookingId,
				referenceNumber: bookings.referenceNumber,
				bookingStatus: bookings.status,
				clientName: users.name,
				amountCentavos: payments.amountCentavos,
				channelCode: payments.channelCode,
				providerCode: payments.providerCode,
				providerReference: payments.providerReference,
				isSimulated: payments.isSimulated,
				timedOutAt: payments.updatedAt,
			})
			.from(payments)
			.innerJoin(bookings, eq(bookings.id, payments.bookingId))
			.innerJoin(users, eq(users.id, bookings.clientId))
			.where(
				and(
					eq(payments.status, "expired"),
					ne(payments.providerCode, ONSITE_PROVIDER_CODE),
					eq(bookings.status, "pending_payment"),
					gte(payments.updatedAt, since)
				)
			)
			.orderBy(desc(payments.updatedAt), desc(payments.id))
			.limit(LIST_LIMIT)
		if (rows.length === 0) return []

		const items = await db
			.select({ bookingId: bookingItems.bookingId, locationId: bookingItems.locationId })
			.from(bookingItems)
			.where(inArray(bookingItems.bookingId, [...new Set(rows.map(row => row.bookingId))]))
		return rows
			.filter(row =>
				visibleToCashier(
					items.filter(item => item.bookingId === row.bookingId),
					scope
				)
			)
			.map(({ providerReference, isSimulated, ...row }) => ({
				...row,
				transactionNumber: transactionNumberOf({
					providerCode: row.providerCode,
					providerReference,
				}),
				isSimulated: isSimulated === true,
			}))
	}

	async resolve(
		input: ResolvePaymentReviewInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<ResolvePaymentReviewResult> {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to resolve exceptions" })

		const [payment] = await db
			.select({ bookingId: payments.bookingId })
			.from(payments)
			.where(eq(payments.id, input.paymentId))
			.limit(1)
		if (!payment) {
			throw new ORPCError("NOT_FOUND", { message: "Payment not found" })
		}
		const items = await db
			.select({ locationId: bookingItems.locationId })
			.from(bookingItems)
			.where(eq(bookingItems.bookingId, payment.bookingId))
		if (!visibleToCashier(items, scope)) {
			await denyOutsideScope(this.auditService, actorId, {
				type: "payment",
				id: input.paymentId,
				notFoundMessage: "Payment not found",
			})
		}
		return this.paymentService.resolveReview(input, actorId, now)
	}
}
