import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import {
	and,
	asc,
	desc,
	eq,
	gte,
	ilike,
	inArray,
	isNotNull,
	isNull,
	lt,
	sql,
	type SQL,
} from "drizzle-orm"

import type {
	CashierBooking,
	CashierOfflineQueue,
	CashierOfflineQueueEntry,
	CashierSearchResult,
	CashierSession,
	CashierSessionState,
	CashierSessionSummary,
	CollectOnsiteInput,
	CollectOnsiteResult,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	cashierSessions,
	locations,
	payments,
	receipts,
	scheduleSlots,
	services,
	syncOperations,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import { NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"
import { displayEmail } from "@/common/users/placeholder-email"
import { manilaDateOf, manilaDateTimeToUtc } from "@/modules/v1/schedules/manila-time"

import { visibleToCashier } from "./cashier-scope"
import { PaymentService } from "./payments.service"
import { ReceiptService, type ReceiptLayout, type RenderedReceipt } from "./receipts.service"
import { DEMO_TRANSACTION_NUMBER_PATTERN, transactionNumberOf } from "./transaction-number"

/**
 * Same rule as `REFERENCE_NUMBER_PATTERN` in @repo/contracts. Kept here
 * because backend Jest cannot load that package's runtime exports.
 */
const REFERENCE_NUMBER_PATTERN = /^QSPS-\d{6}-[A-Z0-9]{6}$/

/** How many bookings one search returns. */
const SEARCH_LIMIT = 20

function nextCalendarDate(date: string): string {
	const next = new Date(`${date}T00:00:00.000Z`)
	next.setUTCDate(next.getUTCDate() + 1)
	return next.toISOString().slice(0, 10)
}

/** `%` and `_` typed by the cashier match themselves, not "anything". */
function likePattern(text: string): string {
	return `%${text.replace(/[\\%_]/g, character => `\\${character}`)}%`
}

function requireActor(actorId: string | null): string {
	if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to use the cashier" })
	return actorId
}

type BookingRow = {
	id: number
	referenceNumber: string
	status: CashierBooking["status"]
	totalCentavos: number
	clientName: string
	clientEmail: string
}

type ItemRow = CashierBooking["items"][number] & {
	bookingId: number
	serviceCategoryId: number
	locationId: number
}

/**
 * The cashier screen (PAY-4, TOR §VIII.1): find a client's booking and record
 * their payment. Read-only apart from `collect`, which hands over to
 * `PaymentService.collectOnsite`: nothing here edits client data or
 * schedules (Annex A).
 *
 * Scope (ADM-2): a booking is visible when one of its items is at a Location
 * the cashier's Scope covers, which is where the client is standing. The
 * Service Category is not checked: cashiers are scoped to the `cashier`
 * category (see cashier-scope.ts). Asking for one outside it answers the same 404 as a
 * missing booking, and the denial is audited.
 */
@Injectable()
export class CashierService {
	constructor(
		private readonly auditService: AuditService,
		private readonly paymentService: PaymentService,
		private readonly receiptService: ReceiptService
	) {}

	/**
	 * By Reference Number (typed, or scanned from the booking QR), client email,
	 * or part of the client's name. Unpaid bookings first.
	 */
	async search(
		query: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<CashierSearchResult> {
		const cashierId = requireActor(actorId)
		const text = query.trim()
		const reference = text.toUpperCase()

		if (REFERENCE_NUMBER_PATTERN.test(reference)) {
			const [booking] = await this.bookingRows(eq(bookings.referenceNumber, reference))
			if (!booking) return { bookings: [] }
			const items = await this.itemRows([booking.id])
			if (!this.visible(items, scope)) {
				await denyOutsideScope(this.auditService, cashierId, {
					type: "booking",
					id: booking.id,
					notFoundMessage: `No booking ${reference} at your location`,
				})
			}
			return { bookings: [await this.toCashierBooking(booking, items)] }
		}

		// RON-285: a demo gateway transaction number (e.g. GC-261205-7Q4K9M2X) finds its booking.
		if (DEMO_TRANSACTION_NUMBER_PATTERN.test(reference)) {
			const [match] = await db
				.select({ bookingId: payments.bookingId })
				.from(payments)
				.where(eq(payments.providerReference, reference))
				.limit(1)
			if (!match) return { bookings: [] }
			const [booking] = await this.bookingRows(eq(bookings.id, match.bookingId))
			if (!booking) return { bookings: [] }
			const items = await this.itemRows([booking.id])
			if (!this.visible(items, scope)) {
				await denyOutsideScope(this.auditService, cashierId, {
					type: "booking",
					id: booking.id,
					notFoundMessage: `No booking with transaction ${reference} at your location`,
				})
			}
			return { bookings: [await this.toCashierBooking(booking, items)] }
		}

		const condition = text.includes("@")
			? ilike(users.email, likePattern(text))
			: ilike(users.name, likePattern(text))
		// Read a few more than shown: some may be outside Scope.
		const rows = await this.bookingRows(condition, SEARCH_LIMIT * 3)
		const items = await this.itemRows(rows.map(row => row.id))
		const visible = rows
			.filter(row =>
				this.visible(
					items.filter(item => item.bookingId === row.id),
					scope
				)
			)
			.slice(0, SEARCH_LIMIT)

		return {
			bookings: await Promise.all(
				visible.map(row =>
					this.toCashierBooking(
						row,
						items.filter(item => item.bookingId === row.id)
					)
				)
			),
		}
	}

	/** One booking with its fee breakdown, inside Scope. */
	async get(
		bookingId: number,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<CashierBooking> {
		const cashierId = requireActor(actorId)
		const { booking, items } = await this.requireInScope(bookingId, cashierId, scope)
		return this.toCashierBooking(booking, items)
	}

	/** Today's minimal, non-personal queue is the only cashier data persisted offline. */
	async todayQueue(
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<CashierOfflineQueue> {
		requireActor(actorId)
		const businessDate = manilaDateOf(now)
		const start = manilaDateTimeToUtc(businessDate, "00:00")
		const end = manilaDateTimeToUtc(nextCalendarDate(businessDate), "00:00")
		const candidates = await db
			.select({ id: bookings.id })
			.from(bookings)
			.innerJoin(bookingItems, eq(bookingItems.bookingId, bookings.id))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(
				and(
					eq(bookings.status, "pending_payment"),
					gte(scheduleSlots.startsAt, start),
					lt(scheduleSlots.startsAt, end)
				)
			)
		const bookingIds = [...new Set(candidates.map(row => row.id))]
		if (bookingIds.length === 0) return { businessDate, bookings: [] }

		const bookingRows = await this.bookingRows(inArray(bookings.id, bookingIds), bookingIds.length)
		const items = await this.itemRows(bookingIds)
		const visible = bookingRows.filter(booking =>
			this.visible(
				items.filter(item => item.bookingId === booking.id),
				scope
			)
		)

		return {
			businessDate,
			bookings: visible.map(
				booking =>
					({
						bookingId: booking.id,
						referenceNumber: booking.referenceNumber,
						status: booking.status,
						items: items
							.filter(item => item.bookingId === booking.id)
							.map(item => ({
								serviceName: item.serviceName,
								locationName: item.locationName,
								startsAt: item.startsAt,
								endsAt: item.endsAt,
								feeCentavos: item.feeCentavos,
							})),
						totalCentavos: booking.totalCentavos,
					}) satisfies CashierOfflineQueueEntry
			),
		}
	}

	async currentSession(actorId: string | null): Promise<CashierSessionState> {
		const cashierId = requireActor(actorId)
		const [session] = await db
			.select()
			.from(cashierSessions)
			.where(and(eq(cashierSessions.cashierId, cashierId), isNull(cashierSessions.closedAt)))
			.limit(1)
		if (session) return { session, latestSession: session }
		const [latestSession] = await db
			.select()
			.from(cashierSessions)
			.where(and(eq(cashierSessions.cashierId, cashierId), isNotNull(cashierSessions.closedAt)))
			.orderBy(desc(cashierSessions.closedAt))
			.limit(1)
		return { session: null, latestSession: latestSession ?? null }
	}

	async openSession(actorId: string | null, now: Date = new Date()): Promise<CashierSession> {
		const cashierId = requireActor(actorId)
		return db.transaction(async tx => {
			await tx.execute(
				sql`select pg_advisory_xact_lock(hashtext(${`cashier-session:${cashierId}`}))`
			)
			const [active] = await tx
				.select({ id: cashierSessions.id })
				.from(cashierSessions)
				.where(and(eq(cashierSessions.cashierId, cashierId), isNull(cashierSessions.closedAt)))
				.limit(1)
			if (active) {
				throw new ORPCError("CONFLICT", { message: "A cashier session is already open" })
			}

			const [session] = await tx
				.insert(cashierSessions)
				.values({ cashierId, openedAt: now })
				.returning()
			if (!session) throw new Error("Cashier session could not be opened")
			await this.auditService.record(
				{
					domain: "payments",
					action: "cashier.session.open",
					actorId: cashierId,
					targetType: "cashier_session",
					targetId: String(session.id),
					oldValue: null,
					newValue: { status: "open", changedFields: ["openedAt"] },
				},
				tx
			)
			return session
		})
	}

	async closeSession(
		sessionId: number,
		actorId: string | null,
		now: Date = new Date()
	): Promise<CashierSession> {
		const cashierId = requireActor(actorId)
		return db.transaction(async tx => {
			const [session] = await tx
				.select()
				.from(cashierSessions)
				.where(
					and(
						eq(cashierSessions.id, sessionId),
						eq(cashierSessions.cashierId, cashierId),
						isNull(cashierSessions.closedAt)
					)
				)
				.for("update")
				.limit(1)
			if (!session) throw new ORPCError("NOT_FOUND", { message: "Open cashier session not found" })

			const [closed] = await tx
				.update(cashierSessions)
				.set({ closedAt: now })
				.where(eq(cashierSessions.id, sessionId))
				.returning()
			if (!closed) throw new Error("Cashier session could not be closed")
			await this.auditService.record(
				{
					domain: "payments",
					action: "cashier.session.close",
					actorId: cashierId,
					targetType: "cashier_session",
					targetId: String(session.id),
					oldValue: { closedAt: null },
					newValue: { closedAt: now, changedFields: ["closedAt"] },
				},
				tx
			)
			return closed
		})
	}

	async sessionSummary(sessionId: number, actorId: string | null): Promise<CashierSessionSummary> {
		const cashierId = requireActor(actorId)
		const [session] = await db
			.select({ id: cashierSessions.id, cashierId: cashierSessions.cashierId })
			.from(cashierSessions)
			.where(eq(cashierSessions.id, sessionId))
			.limit(1)
		if (!session || session.cashierId !== cashierId) {
			throw new ORPCError("NOT_FOUND", { message: "Cashier session not found" })
		}

		const operations = await db
			.select({
				kind: syncOperations.kind,
				status: syncOperations.status,
				payload: syncOperations.payload,
			})
			.from(syncOperations)
			.where(eq(syncOperations.cashierSessionId, sessionId))

		let provisionalTotalCentavos = 0
		let confirmedCount = 0
		let pendingCount = 0
		let conflictCount = 0
		for (const operation of operations) {
			if (operation.kind !== "onsite-payment") continue
			const amount = operation.payload.amountDueCentavos
			if (typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0) {
				provisionalTotalCentavos += amount
			}
			if (operation.status === "applied") confirmedCount++
			else if (operation.status === "received" || operation.status === "held") pendingCount++
			else if (operation.status === "conflict" || operation.status === "discarded") conflictCount++
		}
		return { sessionId, provisionalTotalCentavos, confirmedCount, pendingCount, conflictCount }
	}

	/** Record the payment (PaymentService.collectOnsite), inside Scope. */
	async collect(
		input: CollectOnsiteInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<CollectOnsiteResult> {
		const cashierId = requireActor(actorId)
		await this.requireInScope(input.bookingId, cashierId, scope)
		return this.paymentService.collectOnsite(input, cashierId, now)
	}

	/**
	 * Print or reprint a receipt for a booking in Scope: A4, or the narrow
	 * passbook-printer layout.
	 */
	async receipt(
		paymentId: number,
		layout: ReceiptLayout,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<RenderedReceipt> {
		const cashierId = requireActor(actorId)
		const [payment] = await db
			.select({ bookingId: payments.bookingId })
			.from(payments)
			.where(eq(payments.id, paymentId))
			.limit(1)
		if (!payment) {
			throw new ORPCError("NOT_FOUND", { message: "Receipt not found" })
		}
		await this.requireInScope(payment.bookingId, cashierId, scope, "Receipt not found")
		return this.receiptService.renderForStaff(paymentId, layout)
	}

	private async requireInScope(
		bookingId: number,
		cashierId: string,
		scope: ResolvedScope,
		notFoundMessage = "Booking not found"
	): Promise<{ booking: BookingRow; items: ItemRow[] }> {
		const [booking] = await this.bookingRows(eq(bookings.id, bookingId))
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: notFoundMessage })
		}
		const items = await this.itemRows([booking.id])
		if (!this.visible(items, scope)) {
			await denyOutsideScope(this.auditService, cashierId, {
				type: "booking",
				id: booking.id,
				notFoundMessage,
			})
		}
		return { booking, items }
	}

	private visible(items: ItemRow[], scope: ResolvedScope): boolean {
		return visibleToCashier(items, scope)
	}

	private bookingRows(condition: SQL, limit = 1): Promise<BookingRow[]> {
		return db
			.select({
				id: bookings.id,
				referenceNumber: bookings.referenceNumber,
				status: bookings.status,
				totalCentavos: bookings.totalCentavos,
				clientName: users.name,
				clientEmail: users.email,
			})
			.from(bookings)
			.innerJoin(users, eq(users.id, bookings.clientId))
			.where(condition)
			.orderBy(
				// Unpaid first: that is what the cashier is there to collect.
				sql`case when ${bookings.status} = 'pending_payment' then 0 else 1 end`,
				desc(bookings.createdAt)
			)
			.limit(limit)
	}

	private async itemRows(bookingIds: number[]): Promise<ItemRow[]> {
		if (bookingIds.length === 0) return []
		return db
			.select({
				bookingId: bookingItems.bookingId,
				serviceName: services.name,
				locationName: locations.name,
				startsAt: scheduleSlots.startsAt,
				endsAt: scheduleSlots.endsAt,
				feeCentavos: bookingItems.feeCentavos,
				serviceCategoryId: services.serviceCategoryId,
				locationId: bookingItems.locationId,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, bookingItems.locationId))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(inArray(bookingItems.bookingId, bookingIds))
			.orderBy(asc(bookingItems.id))
	}

	private async toCashierBooking(booking: BookingRow, items: ItemRow[]): Promise<CashierBooking> {
		const [paid] = await db
			.select({
				paymentId: payments.id,
				receiptNumber: receipts.receiptNumber,
				providerCode: payments.providerCode,
				providerReference: payments.providerReference,
				isSimulated: payments.isSimulated,
			})
			.from(payments)
			.leftJoin(receipts, eq(receipts.paymentId, payments.id))
			.where(and(eq(payments.bookingId, booking.id), eq(payments.status, "succeeded")))
			.orderBy(asc(payments.id))
			.limit(1)

		return {
			bookingId: booking.id,
			referenceNumber: booking.referenceNumber,
			status: booking.status,
			clientName: booking.clientName,
			clientEmail: displayEmail(booking.clientEmail),
			items: items.map(item => ({
				serviceName: item.serviceName,
				locationName: item.locationName,
				startsAt: item.startsAt,
				endsAt: item.endsAt,
				feeCentavos: item.feeCentavos,
			})),
			totalCentavos: booking.totalCentavos,
			paidPayment: paid
				? {
						paymentId: paid.paymentId,
						receiptNumber: paid.receiptNumber,
						transactionNumber: transactionNumberOf(paid),
						isSimulated: paid.isSimulated === true,
					}
				: null,
		}
	}
}
