import { Inject, Injectable, Optional } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, gt, gte, inArray, lt, or, sql, type SQL } from "drizzle-orm"

import type {
	ACTIVE_BOOKING_EXISTS,
	ActiveBookingErrorData,
	ActiveBookingReason,
	Booking,
	BookingClientCancelRefund,
	BookingDetail,
	BookingIssuedDocument,
	BookingItem,
	BookingItemStatus,
	BookingPaymentDetail,
	BookingReceiptDetail,
	BookingRefundDetail,
	BookingStatus,
	BookingSummary,
	CreateBookingInput,
	ExpediteDates,
	ExpediteDatesRequest,
	FormSubmission,
	MyBookingsResponse,
	RequestExpediteInput,
	RescheduleBookingItemInput,
	UpdateBookingItemFormInput,
} from "@repo/contracts"
// RON-297: the one expedite date rule. A subpath import: backend Jest cannot
// load the package's main entry at run time.
import {
	classifyExpediteDate,
	type ExpediteDateRules,
	type ExpediteDateSlot,
} from "@repo/contracts/expedite-dates"
import {
	bookingItems,
	bookings,
	documents,
	expediteRequests,
	formSubmissions,
	locations,
	paymentChannels,
	payments,
	policyAcceptances,
	receipts,
	refundRequests,
	scheduleSlots,
	services,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { NotificationService } from "@/common/notifications/notification.service"
import { PolicyService } from "@/common/policy/policy.service"
import {
	FORM_SUBMISSIONS,
	FORM_UPLOADS,
	type FormSubmissionPreparer,
	type PreparedSubmission,
	type UploadConfirmer,
} from "@/modules/v1/forms/form-submissions.token"
import type {
	LegacyBookingItemInput,
	LegacyImportOutcome,
} from "@/modules/v1/migration/import-rules"
import { loadPoliciesForServices } from "@/modules/v1/policies/policy-document-rules"
import {
	eachDate,
	manilaDateOf,
	manilaDateTimeToUtc,
	manilaMonthRange,
} from "@/modules/v1/schedules/manila-time"

import {
	IN_FLIGHT_PAYMENT_STATUSES,
	PAYMENT_DEFERRAL_MAX_HOURS,
	PAYMENT_IN_FLIGHT_MINUTES,
	type BookingCancelReason,
} from "./booking-expiry"
import { canOverrideItem, canTransitionItem, isTerminalItem } from "./booking-item-state"
import { canOverride, canTransition, initialStatus, toClientBookingStatus } from "./booking-state"
import { clientCancelRefundRefusal, refundableCentavos } from "./client-cancel-refund"
import { generateReferenceNumber } from "./reference-number"

const AUDIT_DOMAIN_BOOKINGS = "bookings"

/** Audit domain of cancellations made by the expiry job (System, no actor). */
export const AUDIT_DOMAIN_BOOKING_EXPIRY = "booking-expiry"

/** How many times to draw a new Reference Number when one is already taken. */
const MAX_REFERENCE_ATTEMPTS = 5

const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 86_400_000

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** The database, or a transaction: anything that can run a select. */
export type Reader = typeof db | Transaction

type BookingItemsById = Map<number, BookingItem[]>

/** One Service in a checkout, with the rows it was checked against (BKG-3). */
interface CheckoutLine {
	slot: typeof scheduleSlots.$inferSelect
	service: typeof services.$inferSelect
	location: typeof locations.$inferSelect
}

/** A saved Booking Item and the checkout line it came from. */
type SavedItem = typeof bookingItems.$inferSelect & { line: CheckoutLine }

/**
 * PRC-2: a checkout a Processing Officer makes for a walk-in client. The
 * Booking belongs to `clientId`, is recorded as created by the officer, and
 * every slot must be at the officer's Location. A slot already in progress
 * may be chosen, since the client is at the counter.
 */
export interface WalkInCheckout {
	clientId: string
	locationId: number
}

/**
 * BKG-7: a VIP Booking staff make for an existing client. It ignores slot
 * capacity (the slot may go over it), is limited to one Service, counts
 * against the Location's `booking.vip_daily_limit` for that day, and must
 * state a justification. Payment rules are unchanged.
 */
export interface VipCheckout {
	kind: "vip"
	clientId: string
	justification: string
}

function isVip(checkout: WalkInCheckout | VipCheckout | undefined): checkout is VipCheckout {
	return checkout !== undefined && "kind" in checkout && checkout.kind === "vip"
}

/**
 * RON-250 (R232): the client's Bookings that still count as active. A Booking
 * is active while it is unpaid (`pending_payment`), or paid with at least one
 * Service still `booked` in a slot that has not ended. Completed, cancelled,
 * refunded, forfeited and refund-requested Bookings, and paid ones whose
 * appointments are over or under way, do not count. One Booking may still hold
 * several Services (BKG-3).
 */
export function activeBookingOf(clientId: string, now: Date): SQL | undefined {
	const upcomingItem = and(
		eq(bookingItems.bookingId, bookings.id),
		eq(bookingItems.status, "booked"),
		gt(scheduleSlots.endsAt, now)
	)
	return and(
		eq(bookings.clientId, clientId),
		or(
			eq(bookings.status, "pending_payment"),
			and(
				eq(bookings.status, "paid"),
				sql`exists (select 1 from ${bookingItems} inner join ${scheduleSlots} on ${eq(scheduleSlots.id, bookingItems.scheduleSlotId)} where ${upcomingItem})`
			)
		)
	)
}

/** RON-297: the slot fields the expedite date rule reads, for one Service at one Location. */
async function loadExpediteSlots(
	reader: Reader,
	serviceId: number,
	locationId: number,
	from: Date,
	to: Date
): Promise<ExpediteDateSlot[]> {
	return reader
		.select({
			startsAt: scheduleSlots.startsAt,
			capacity: scheduleSlots.capacity,
			bookedCount: scheduleSlots.bookedCount,
			isDisabled: scheduleSlots.isDisabled,
		})
		.from(scheduleSlots)
		.where(
			and(
				eq(scheduleSlots.serviceId, serviceId),
				eq(scheduleSlots.locationId, locationId),
				gte(scheduleSlots.startsAt, from),
				lt(scheduleSlots.startsAt, to)
			)
		)
}

/**
 * RON-250: the typed refusal of a client checkout, naming the active Booking.
 * RON-297: an expedite request is refused the same way (`for: "expedite"`),
 * since approving it would give the client a second active Booking.
 */
export function activeBookingError(
	active: {
		id: number
		referenceNumber: string
		status: BookingStatus
	},
	options: { for?: "checkout" | "expedite" } = {}
): ORPCError<typeof ACTIVE_BOOKING_EXISTS, ActiveBookingErrorData> {
	const reason: ActiveBookingReason = active.status === "pending_payment" ? "unpaid" : "upcoming"
	const expedite = options.for === "expedite"
	const message =
		reason === "unpaid"
			? expedite
				? `You already have a booking awaiting payment (${active.referenceNumber}). Pay or cancel it before requesting an expedite booking. One booking holds one schedule at a time.`
				: `You already have a booking awaiting payment (${active.referenceNumber}). Pay or cancel it before booking again. One booking can hold several services.`
			: expedite
				? `You already have an upcoming appointment (${active.referenceNumber}). You can request an expedite booking after it is completed or its date has passed, or cancel it first.`
				: `You already have an upcoming appointment (${active.referenceNumber}). You can book again after it is completed or its date has passed. One booking can hold several services.`
	return new ORPCError(ACTIVE_BOOKING_CODE, {
		status: 409,
		message,
		data: { bookingId: active.id, referenceNumber: active.referenceNumber, reason },
	})
}

/**
 * RON-250: the typed error code of `bookings.create` (contracts error map).
 * Spelled out here, checked against the contract's type, so the service does
 * not load the contracts package at run time.
 */
const ACTIVE_BOOKING_CODE: typeof ACTIVE_BOOKING_EXISTS = "ACTIVE_BOOKING_EXISTS"

/** Statuses that count against the VIP daily limit: every VIP Booking still in force. */
const VIP_COUNTED_STATUSES = ["pending_payment", "paid", "completed", "refund_requested"] as const

/** What happened when staff tried to check a Booking in (PRC-1). */
export type CheckInResult =
	| { ok: true; bookingItemIds: number[]; checkedInIds: number[] }
	| { ok: false; reason: "payment_required"; bookingStatus: BookingStatus }
	| { ok: false; reason: "no_items_here" }

/**
 * Bookings (BKG-1). The only code that changes `bookings.status`,
 * `booking_items.status` (PRC-1, CRT-1) and `schedule_slots.booked_count`
 * (DOMAIN-MODEL.md section 6). BKG-2 adds cancelling: by the client, and by
 * the expiry job in `common/maintenance/`. BKG-3 books several Services in
 * one checkout. BKG-4 adds My Transactions and Booking details. BKG-5 adds client rescheduling of a booked item.
 * BKG-6 adds Expedite Bookings: requested without a slot, then approved into one or rejected.
 */
@Injectable()
export class BookingService {
	constructor(
		private readonly auditService: AuditService,
		private readonly policyService: PolicyService,
		// FRM-2. Optional only so unit tests that build the service by hand still work;
		// BookingsModule always provides it through FormsModule.
		@Optional() @Inject(FORM_SUBMISSIONS) private readonly formSubmissions?: FormSubmissionPreparer,
		// BKG-6: the expedite request's travel document. Optional for the same reason.
		@Optional() @Inject(FORM_UPLOADS) private readonly uploads?: UploadConfirmer
	) {}

	/**
	 * BKG-4: list all bookings owned by the signed-in client, newest first.
	 * Enforces `clientId = actorId` at the database layer.
	 */
	async listOwn(actorId: string | null): Promise<MyBookingsResponse> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to view your transactions" })
		}

		const rows = await db
			.select()
			.from(bookings)
			.where(eq(bookings.clientId, actorId))
			.orderBy(desc(bookings.createdAt), desc(bookings.id))

		if (rows.length === 0) return { bookings: [] }

		const itemsByBooking = await this.loadItemsForBookings(
			db,
			rows.map(row => row.id)
		)

		// BKG-6: an expedite request has no item until it is approved; the
		// client follows it on the Expedite requests page instead.
		const withItems = rows.filter(row => (itemsByBooking.get(row.id) ?? []).length > 0)
		const refundStatusByBooking = await this.latestRefundStatuses(
			db,
			withItems.map(row => row.id)
		)
		const summaries: BookingSummary[] = withItems.map(row => ({
			id: row.id,
			referenceNumber: row.referenceNumber,
			status: row.status,
			source: row.source,
			clientStatus: toClientBookingStatus(row.status),
			totalCentavos: row.totalCentavos,
			payOnsite: row.payOnsite,
			holdExpiresAt: row.holdExpiresAt,
			createdAt: row.createdAt,
			items: itemsByBooking.get(row.id) ?? [],
			refundStatus: refundStatusByBooking.get(row.id) ?? null,
		}))

		return { bookings: summaries }
	}

	/**
	 * BKG-4: read one booking owned by the signed-in client, including each
	 * item's processing status, payment details, e-Receipt, and issued
	 * Documents. Someone else's Booking answers like a missing one (`404
	 * NOT_FOUND`) and the attempt is audited as denied.
	 */
	async getOwn(
		bookingId: number,
		actorId: string | null,
		now: Date = new Date()
	): Promise<BookingDetail> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to view your booking" })
		}

		const [row] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1)

		if (!row || row.clientId !== actorId) {
			await this.recordDenial(actorId, "booking.read", bookingId, row ? "not_owner" : "not_found")
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}

		const booking = await this.loadBooking(db, row.id)
		if (booking.items.length === 0) {
			// BKG-6: an expedite request waiting for approval, or rejected.
			throw new ORPCError("NOT_FOUND", {
				message: "This expedite request has no booking details yet. See Expedite requests.",
			})
		}
		const payment = await this.loadLatestPayment(db, booking.id)
		const receipt = payment ? await this.loadReceiptForPayment(db, payment.id) : null
		const issuedDocuments = await this.loadDocumentsForItems(db, booking.items)
		const refund = await this.loadClientRefund(db, booking.id, actorId)
		const clientCancelRefund =
			booking.status === "paid" ? await this.clientCancelRefundFor(db, booking.id, now) : null

		return {
			...booking,
			clientStatus: toClientBookingStatus(booking.status),
			// payments has no paid-at column: the e-Receipt is issued when the payment succeeds.
			payment: payment && receipt ? { ...payment, paidAt: receipt.issuedAt } : payment,
			receipt,
			documents: issuedDocuments,
			refund,
			clientCancelRefund,
		}
	}

	/**
	 * RON-299: what the client may do about a refund of this Booking: null
	 * unless it is paid with a succeeded payment and no open or settled refund;
	 * otherwise `allowed`, or `contact_boq` when the rule refuses it.
	 */
	private async clientCancelRefundFor(
		reader: Reader,
		bookingId: number,
		now: Date = new Date()
	): Promise<BookingClientCancelRefund | null> {
		const state = await this.loadClientCancelRefundState(reader, bookingId)
		if (!state.payment) return null
		const policy = await this.clientCancelRefundPolicy()
		const refusal = clientCancelRefundRefusal({
			status: state.status,
			itemStatuses: state.itemStatuses,
			earliestStartsAt: state.earliestStartsAt,
			paidAt: state.payment.paidAt,
			hasOpenOrSettledRefund: state.hasOpenOrSettledRefund,
			...policy,
			now,
		})
		if (refusal === "not_paid" || refusal === "refund_exists" || refusal === "no_payment") {
			return null
		}
		return {
			availability: refusal === null ? "allowed" : "contact_boq",
			refundCentavos: state.payment.refundCentavos,
			minHoursBefore: policy.minHoursBefore,
		}
	}

	/**
	 * RON-299: the Policy values of the client cancel-and-refund rule. Falls
	 * back to the documented defaults if the store cannot answer.
	 */
	async clientCancelRefundPolicy(): Promise<{ minHoursBefore: number; refundWindowDays: number }> {
		const read = async (
			key: "booking.client_cancel_min_hours_before" | "payment.refund_window_days",
			fallback: number
		) => {
			try {
				const value = await this.policyService.get(key)
				return typeof value === "number" && Number.isFinite(value) ? value : fallback
			} catch {
				return fallback
			}
		}
		const [minHoursBefore, refundWindowDays] = await Promise.all([
			read("booking.client_cancel_min_hours_before", 24),
			read("payment.refund_window_days", 30),
		])
		return { minHoursBefore, refundWindowDays }
	}

	/**
	 * RON-299: the facts the client cancel-and-refund rule reads about one
	 * Booking: its status, its items, its earliest appointment, the succeeded
	 * payment applied to it (not one flagged by PAY-6), and whether a refund
	 * is open or that payment was already refunded. Read in the caller's
	 * transaction when it is about to act on them.
	 */
	async loadClientCancelRefundState(reader: Reader, bookingId: number) {
		const [booking] = await reader
			.select({ status: bookings.status, clientId: bookings.clientId })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.limit(1)
		if (!booking) throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		const items = await reader
			.select({ status: bookingItems.status, startsAt: scheduleSlots.startsAt })
			.from(bookingItems)
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(eq(bookingItems.bookingId, bookingId))
		const [payment] = await reader
			.select({
				id: payments.id,
				amountCentavos: payments.amountCentavos,
				convenienceFeeCentavos: payments.convenienceFeeCentavos,
				updatedAt: payments.updatedAt,
				issuedAt: receipts.issuedAt,
			})
			.from(payments)
			.leftJoin(receipts, eq(receipts.paymentId, payments.id))
			.where(
				and(
					eq(payments.bookingId, bookingId),
					eq(payments.status, "succeeded"),
					eq(payments.needsReview, false)
				)
			)
			.orderBy(desc(payments.id))
			.limit(1)
		const [refund] = await reader
			.select({ id: refundRequests.id })
			.from(refundRequests)
			.where(
				and(
					eq(refundRequests.bookingId, bookingId),
					or(
						inArray(refundRequests.status, ["requested", "approved"]),
						and(
							eq(refundRequests.status, "settled"),
							payment ? eq(refundRequests.paymentId, payment.id) : sql`true`
						)
					)
				)
			)
			.limit(1)
		const earliest = items.reduce<Date | null>(
			(min, item) => (min === null || item.startsAt < min ? item.startsAt : min),
			null
		)
		return {
			status: booking.status,
			clientId: booking.clientId,
			itemStatuses: items.map(item => item.status),
			earliestStartsAt: earliest,
			payment: payment
				? {
						id: payment.id,
						// The refund window runs from when the money arrived (as PAY-7 filing).
						paidAt: payment.issuedAt ?? payment.updatedAt,
						refundCentavos: refundableCentavos(payment),
					}
				: null,
			hasOpenOrSettledRefund: refund !== undefined,
		}
	}

	/** RON-299: the latest refund (not forfeiture) request on the client's Booking. */
	private async loadClientRefund(
		reader: Reader,
		bookingId: number,
		clientId: string
	): Promise<BookingRefundDetail | null> {
		const [row] = await reader
			.select({
				id: refundRequests.id,
				status: refundRequests.status,
				decisionNote: refundRequests.decisionNote,
				requestedBy: refundRequests.requestedBy,
				includeConvenienceFee: refundRequests.includeConvenienceFee,
				amountCentavos: payments.amountCentavos,
				convenienceFeeCentavos: payments.convenienceFeeCentavos,
				needsReview: payments.needsReview,
			})
			.from(refundRequests)
			.innerJoin(payments, eq(payments.id, refundRequests.paymentId))
			.where(
				and(
					eq(refundRequests.bookingId, bookingId),
					eq(refundRequests.kind, "refund"),
					// A PAY-6 exception refund is about money never applied to this Booking.
					eq(payments.needsReview, false)
				)
			)
			.orderBy(desc(refundRequests.createdAt), desc(refundRequests.id))
			.limit(1)
		if (!row) return null
		return {
			id: row.id,
			status: row.status,
			amountCentavos: refundableCentavos(row, {
				includeConvenienceFee: row.includeConvenienceFee,
			}),
			decisionNote: row.status === "rejected" ? row.decisionNote : null,
			filedByYou: row.requestedBy === clientId,
		}
	}

	/** RON-299: the latest refund request's status per Booking (refunds only, not PAY-6 exceptions). */
	private async latestRefundStatuses(
		reader: Reader,
		bookingIds: number[]
	): Promise<Map<number, BookingRefundDetail["status"]>> {
		const statuses = new Map<number, BookingRefundDetail["status"]>()
		if (bookingIds.length === 0) return statuses
		const rows = await reader
			.select({ bookingId: refundRequests.bookingId, status: refundRequests.status })
			.from(refundRequests)
			.innerJoin(payments, eq(payments.id, refundRequests.paymentId))
			.where(
				and(
					inArray(refundRequests.bookingId, bookingIds),
					eq(refundRequests.kind, "refund"),
					eq(payments.needsReview, false)
				)
			)
			.orderBy(asc(refundRequests.createdAt), asc(refundRequests.id))
		// Ascending, so the latest request per Booking is written last.
		for (const row of rows) statuses.set(row.bookingId, row.status)
		return statuses
	}

	/**
	 * RON-299: the client cancels their own paid Booking to have it refunded,
	 * in the caller's transaction (RefundRequestService files the refund in
	 * the same one). Same effect as the BKG-8 override cancel: `cancelled`
	 * with `cancel_reason = client_cancelled`, each item's place released in
	 * slot order, audited, the client notified. The caller has checked the
	 * rule (`clientCancelRefundRefusal`) on the locked Booking.
	 */
	async cancelPaidForClientRefund(
		tx: Transaction,
		bookingId: number,
		options: { actorId: string; now: Date }
	): Promise<void> {
		const [booking] = await tx
			.select({ id: bookings.id, status: bookings.status })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.for("update")
		if (!booking) throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		if (!canOverride(booking.status, "cancelled")) {
			throw new ORPCError("CONFLICT", {
				message: "Only a paid booking can be cancelled for a refund.",
			})
		}
		const items = await tx
			.select({
				id: bookingItems.id,
				scheduleSlotId: bookingItems.scheduleSlotId,
				status: bookingItems.status,
			})
			.from(bookingItems)
			.where(eq(bookingItems.bookingId, bookingId))
			.orderBy(asc(bookingItems.scheduleSlotId), asc(bookingItems.id))
		if (items.some(item => item.status !== "booked")) {
			throw new ORPCError("CONFLICT", {
				message:
					"A service of this booking has already been checked in or processed, so it cannot be cancelled online. Please contact BOQ.",
			})
		}

		await tx
			.update(bookings)
			.set({
				status: "cancelled",
				cancelReason: "client_cancelled",
				cancelledAt: options.now,
				holdExpiresAt: null,
				updatedAt: options.now,
			})
			.where(eq(bookings.id, bookingId))
		for (const item of items) {
			await tx
				.update(scheduleSlots)
				.set({
					bookedCount: sql`greatest(${scheduleSlots.bookedCount} - 1, 0)`,
					updatedAt: options.now,
				})
				.where(eq(scheduleSlots.id, item.scheduleSlotId))
		}

		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: "booking.cancelled",
				actorId: options.actorId,
				targetType: "booking",
				targetId: String(bookingId),
				oldValue: { status: booking.status },
				newValue: {
					status: "cancelled",
					cancelReason: "client_cancelled",
					forRefund: true,
					releasedScheduleSlotIds: items.map(item => item.scheduleSlotId),
				},
			},
			tx
		)
		await NotificationService.enqueue(
			tx,
			bookingId,
			"booking_cancelled",
			// Its own key: an earlier cancellation of this Booking may have used the plain one.
			`booking:${bookingId}:client-refund-cancelled:${options.now.getTime()}`
		)
	}

	/**
	 * Book one or more Services in one checkout (Flow B, steps 1 to 3; BKG-1,
	 * BKG-3): one Booking with one Booking Item per slot.
	 *
	 * Every slot row is locked, in ascending id order and in one statement,
	 * before any capacity is read. Two checkouts that share slots therefore
	 * always lock them in the same order and cannot deadlock, and when two
	 * clients confirm the last place at the same moment the second waits, then
	 * sees the slot full. The checkout is all or nothing: if any slot cannot
	 * take the booking, nothing is created and the error names that Service
	 * (its data carries the `scheduleSlotId`, so the wizard can ask for a new
	 * slot for that item only).
	 *
	 * ADM-9: refused unless the client accepted every written policy in effect
	 * for any of the Services that requires acceptance; the accepted versions
	 * are stored against the Booking in the same transaction.
	 *
	 * The booking, its items, the counts and the audit entry commit together or
	 * not at all.
	 */
	async create(
		input: CreateBookingInput,
		actorId: string | null,
		now: Date = new Date(),
		staff?: WalkInCheckout | VipCheckout,
		transaction?: Transaction
	): Promise<Booking> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to book" })
		}
		const vip = isVip(staff) ? staff : undefined
		const walkIn = staff && !isVip(staff) ? staff : undefined
		// PRC-2, BKG-7: a walk-in or VIP Booking is the client's; staff only create it.
		const clientId = staff?.clientId ?? actorId
		const kind = vip ? "vip" : walkIn ? "walk-in" : "regular"
		if (vip && input.items.length !== 1) {
			throw new ORPCError("BAD_REQUEST", { message: "A VIP booking is for one service" })
		}
		if (vip && vip.justification.trim().length === 0) {
			throw new ORPCError("BAD_REQUEST", { message: "State why this VIP booking is needed" })
		}

		// ADM-6: the hold comes from the `booking.hold_minutes` Policy.
		const holdMinutes = await this.policyService.get("booking.hold_minutes")
		// BKG-7: how many VIP Bookings one Location may have on one day.
		const vipDailyLimit = vip ? await this.policyService.get("booking.vip_daily_limit") : 0

		const createInTransaction = async (tx: Transaction): Promise<Booking> => {
			// Locks the client's own row so two requests from the same client are
			// handled one after the other, and the unpaid-booking check below holds.
			await tx.select({ id: users.id }).from(users).where(eq(users.id, clientId)).for("update")

			if (staff) {
				// PRC-2, BKG-7: staff checkouts are exempt from the one-active-booking
				// rule (RON-250); only an unpaid booking stops them, as before.
				const [unpaid] = await tx
					.select({ referenceNumber: bookings.referenceNumber })
					.from(bookings)
					.where(and(eq(bookings.clientId, clientId), eq(bookings.status, "pending_payment")))
					.limit(1)
				if (unpaid) {
					throw new ORPCError("CONFLICT", {
						message: `This client already has a booking awaiting payment (${unpaid.referenceNumber}). Collect its payment at the cashier, or cancel it, before booking again.`,
					})
				}
			} else {
				// RON-250 (R232): a client holds one active Booking at a time.
				const [active] = await tx
					.select({
						id: bookings.id,
						referenceNumber: bookings.referenceNumber,
						status: bookings.status,
					})
					.from(bookings)
					.where(activeBookingOf(clientId, now))
					// The unpaid one first: paying or cancelling it is what the client can do now.
					.orderBy(sql`(${bookings.status} = 'pending_payment') desc`, desc(bookings.createdAt))
					.limit(1)
				if (active) throw activeBookingError(active)
			}

			// Flow B step 2: several slots are locked in ascending id order.
			const slotIds = [...new Set(input.items.map(item => item.scheduleSlotId))].sort(
				(a, b) => a - b
			)
			const slotRows = await tx
				.select()
				.from(scheduleSlots)
				.where(inArray(scheduleSlots.id, slotIds))
				.orderBy(asc(scheduleSlots.id))
				.for("update")
			const slotById = new Map(slotRows.map(slot => [slot.id, slot]))
			const unknown = input.items.find(item => !slotById.has(item.scheduleSlotId))
			if (unknown) {
				throw new ORPCError("NOT_FOUND", {
					message: `Schedule slot "${unknown.scheduleSlotId}" was not found`,
					data: { scheduleSlotId: unknown.scheduleSlotId },
				})
			}

			const serviceRows = await tx
				.select()
				.from(services)
				.where(inArray(services.id, [...new Set(slotRows.map(slot => slot.serviceId))]))
			const locationRows = await tx
				.select()
				.from(locations)
				.where(inArray(locations.id, [...new Set(slotRows.map(slot => slot.locationId))]))
			const serviceById = new Map(serviceRows.map(service => [service.id, service]))
			const locationById = new Map(locationRows.map(location => [location.id, location]))

			// Checked in the order the client chose them, so the first problem
			// named is the first one in their cart.
			const lines: CheckoutLine[] = []
			const chosenServiceIds = new Set<number>()
			for (const { scheduleSlotId } of input.items) {
				const slot = slotById.get(scheduleSlotId)
				if (!slot) continue // Unreachable: every id was found above.
				const service = serviceById.get(slot.serviceId)
				const location = locationById.get(slot.locationId)
				const refuse = (message: string) =>
					new ORPCError("CONFLICT", { message, data: { scheduleSlotId } })

				if (!service?.isActive) {
					throw refuse(
						`${service?.name ?? "One of the services"} is not available for booking. Remove it from your booking.`
					)
				}
				if (chosenServiceIds.has(service.id)) {
					throw new ORPCError("BAD_REQUEST", {
						message: `${service.name} is in your booking twice. Keep one slot for it.`,
						data: { scheduleSlotId },
					})
				}
				if (!location?.isActive) {
					throw refuse(
						`${location?.name ?? "This location"} is not taking bookings. Choose a new slot for ${service.name}.`
					)
				}
				if (slot.isDisabled) {
					throw refuse(
						`The slot you chose for ${service.name} is no longer available. Choose a new slot for it.`
					)
				}
				// PRC-2: a walk-in may join a slot already in progress, until it ends.
				const walkInMayJoin = walkIn !== undefined && slot.endsAt.getTime() > now.getTime()
				if (slot.startsAt.getTime() <= now.getTime() && !walkInMayJoin) {
					throw refuse(
						`The slot you chose for ${service.name} has already started. Choose a new slot for it.`
					)
				}
				if (walkIn && slot.locationId !== walkIn.locationId) {
					throw refuse(
						`The slot you chose for ${service.name} is not at your location. Choose one of today's slots here.`
					)
				}
				// BKG-7: a VIP Booking is not limited by capacity.
				if (!vip && slot.bookedCount >= slot.capacity) {
					throw refuse(`The slot you chose for ${service.name} is full. Choose a new slot for it.`)
				}
				chosenServiceIds.add(service.id)
				lines.push({ slot, service, location })
			}

			// BKG-7: the VIP daily limit, per Location and Manila day of the
			// appointment. The Location row is locked (after the slots, as everywhere)
			// so two VIP checkouts for the same day are counted one after the other.
			const vipLine = vip ? lines[0] : undefined
			if (vipLine) {
				await tx
					.select({ id: locations.id })
					.from(locations)
					.where(eq(locations.id, vipLine.location.id))
					.for("update")
				const day = manilaDateOf(vipLine.slot.startsAt)
				const dayStart = manilaDateTimeToUtc(day, "00:00")
				const dayEnd = new Date(dayStart.getTime() + MS_PER_DAY)
				const [counted] = await tx
					.select({ count: sql<number>`count(distinct ${bookings.id})::int` })
					.from(bookings)
					.innerJoin(bookingItems, eq(bookingItems.bookingId, bookings.id))
					.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
					.where(
						and(
							eq(bookings.kind, "vip"),
							inArray(bookings.status, [...VIP_COUNTED_STATUSES]),
							eq(bookingItems.locationId, vipLine.location.id),
							gte(scheduleSlots.startsAt, dayStart),
							lt(scheduleSlots.startsAt, dayEnd)
						)
					)
				const used = counted?.count ?? 0
				if (used >= vipDailyLimit) {
					throw new ORPCError("CONFLICT", {
						message: `${vipLine.location.name} already has ${used} VIP ${used === 1 ? "booking" : "bookings"} on this day, the most allowed (${vipDailyLimit}). Choose another day or ask an administrator to raise the limit.`,
						data: { vipDailyLimit, used },
					})
				}
			}

			// ADM-9: every written policy in effect for any of these Services that
			// requires acceptance must be accepted, in the version in effect now.
			// Read in this transaction, so what is checked is what is stored.
			const accepted = new Set(input.acceptedPolicyDocumentIds)
			const applicable = await loadPoliciesForServices(tx, [...chosenServiceIds], manilaDateOf(now))
			const notAccepted = applicable.find(
				policy => policy.requiresAcceptance && !accepted.has(policy.id)
			)
			if (notAccepted) {
				throw new ORPCError("BAD_REQUEST", {
					message: `Please read and accept "${notAccepted.title}" before booking. If you already did, it was updated while you were booking: review it again.`,
				})
			}
			const acceptedPolicies = applicable.filter(policy => accepted.has(policy.id))

			// FRM-2: each Service with an active questionnaire needs valid answers
			// to that version. Checked before anything is written, in cart order.
			const formBySlotId = new Map(input.items.map(item => [item.scheduleSlotId, item.form]))
			const preparedBySlotId = new Map<number, PreparedSubmission>()
			if (this.formSubmissions) {
				for (const line of lines) {
					const prepared = await this.formSubmissions.prepare(tx, {
						serviceId: line.service.id,
						serviceName: line.service.name,
						form: formBySlotId.get(line.slot.id),
						actorId,
						errorData: { scheduleSlotId: line.slot.id },
					})
					if (prepared) preparedBySlotId.set(line.slot.id, prepared)
				}
			}

			const referenceNumber = await this.unusedReferenceNumber(tx, now)
			const holdExpiresAt = new Date(now.getTime() + holdMinutes * MS_PER_MINUTE)
			// BKG-3: each item keeps the Service fee at booking time; the total is their sum.
			const totalCentavos = lines.reduce((sum, line) => sum + line.service.feeCentavos, 0)

			const [booking] = await tx
				.insert(bookings)
				.values({
					referenceNumber,
					clientId,
					status: initialStatus(kind),
					kind,
					totalCentavos,
					holdExpiresAt,
					// PRC-2: the officer for a walk-in; the client for their own booking.
					createdBy: actorId,
					// BKG-7: required for a VIP Booking.
					vipJustification: vip ? vip.justification.trim() : null,
					// Set here, in UTC, rather than by the database clock (DOMAIN-MODEL.md: timestamps are UTC).
					createdAt: now,
				})
				.returning()
			if (!booking) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Booking could not be created" })
			}

			const savedItems = await tx
				.insert(bookingItems)
				.values(
					lines.map(line => ({
						bookingId: booking.id,
						serviceId: line.slot.serviceId,
						scheduleSlotId: line.slot.id,
						locationId: line.slot.locationId,
						feeCentavos: line.service.feeCentavos,
						status: "booked" as const,
					}))
				)
				.returning()
			// Each saved item paired with what it was booked from, in item id order.
			const lineBySlotId = new Map(lines.map(line => [line.slot.id, line]))
			const items = savedItems
				.map(item => ({ ...item, line: lineBySlotId.get(item.scheduleSlotId) }))
				.filter((item): item is SavedItem => item.line !== undefined)
				.sort((a, b) => a.id - b.id)
			if (items.length !== lines.length) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Booking could not be created" })
			}

			if (acceptedPolicies.length > 0) {
				await tx.insert(policyAcceptances).values(
					acceptedPolicies.map(policy => ({
						bookingId: booking.id,
						policyDocumentId: policy.id,
						clientId,
						acceptedAt: now,
					}))
				)
			}

			// FRM-2: one Form Submission per answered item, against the exact version.
			const submissions = items.flatMap(item => {
				const prepared = preparedBySlotId.get(item.scheduleSlotId)
				return prepared
					? [
							{
								bookingItemId: item.id,
								formTemplateId: prepared.formTemplateId,
								answers: prepared.answers,
							},
						]
					: []
			})
			if (submissions.length > 0) {
				await tx.insert(formSubmissions).values(submissions)
			}
			// One place in each slot, counted by the database on the rows locked
			// above, so no count can be lost. Each slot appears once.
			await tx
				.update(scheduleSlots)
				.set({ bookedCount: sql`${scheduleSlots.bookedCount} + 1`, updatedAt: now })
				.where(inArray(scheduleSlots.id, slotIds))

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.create",
					actorId,
					targetType: "booking",
					targetId: String(booking.id),
					oldValue: null,
					newValue: {
						id: booking.id,
						referenceNumber: booking.referenceNumber,
						clientId: booking.clientId,
						createdBy: booking.createdBy,
						// BKG-7: the stated reason a VIP Booking was made, with its creator and client.
						...(booking.vipJustification ? { vipJustification: booking.vipJustification } : {}),
						status: booking.status,
						kind: booking.kind,
						source: booking.source,
						totalCentavos: booking.totalCentavos,
						holdExpiresAt: holdExpiresAt.toISOString(),
						items: items.map(item => ({
							id: item.id,
							serviceId: item.serviceId,
							scheduleSlotId: item.scheduleSlotId,
							locationId: item.locationId,
							feeCentavos: item.feeCentavos,
							status: item.status,
						})),
						...(submissions.length > 0
							? {
									formSubmissions: submissions.map(row => ({
										bookingItemId: row.bookingItemId,
										formTemplateId: row.formTemplateId,
									})),
								}
							: {}),
						acceptedPolicies: acceptedPolicies.map(policy => ({
							policyDocumentId: policy.id,
							documentKey: policy.documentKey,
							version: policy.version,
						})),
					},
				},
				tx
			)

			if (booking.status === "pending_payment") {
				await NotificationService.enqueue(
					tx,
					booking.id,
					"booking_confirmed",
					`booking:${booking.id}:created`
				)
			}
			return {
				id: booking.id,
				referenceNumber: booking.referenceNumber,
				status: booking.status,
				kind: booking.kind,
				source: booking.source,
				totalCentavos: booking.totalCentavos,
				holdExpiresAt: booking.holdExpiresAt,
				payOnsite: booking.payOnsite,
				cancelReason: booking.cancelReason,
				cancelledAt: booking.cancelledAt,
				createdAt: booking.createdAt,
				items: items.map(item => ({
					id: item.id,
					serviceId: item.serviceId,
					serviceName: item.line.service.name,
					locationId: item.locationId,
					locationName: item.line.location.name,
					scheduleSlotId: item.scheduleSlotId,
					startsAt: item.line.slot.startsAt,
					endsAt: item.line.slot.endsAt,
					feeCentavos: item.feeCentavos,
					rescheduleCount: item.rescheduleCount,
					status: item.status,
				})),
			}
		}
		return transaction ? createInTransaction(transaction) : db.transaction(createInTransaction)
	}

	/**
	 * FRM-2: replace the answers of one item of the caller's own Booking while
	 * it is still unpaid. Locks the Booking, so a payment cannot land halfway.
	 * Once the Booking is paid the answers are final: staff record corrections
	 * in the Assessment (PRC-1). Someone else's Booking answers like a missing
	 * one, and the attempt is audited as denied. The audit keeps which
	 * questions were answered, never the answers.
	 */
	async updateItemForm(
		input: UpdateBookingItemFormInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<FormSubmission> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to change your answers" })
		}
		const preparer = this.formSubmissions
		if (!preparer) {
			throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Questionnaires are not available" })
		}

		const outcome = await db.transaction(async tx => {
			const [booking] = await tx
				.select({ clientId: bookings.clientId, status: bookings.status })
				.from(bookings)
				.where(eq(bookings.id, input.bookingId))
				.for("update")
			if (!booking || booking.clientId !== actorId) {
				return { denied: booking ? ("not_owner" as const) : ("not_found" as const) }
			}
			if (booking.status !== "pending_payment") {
				throw new ORPCError("CONFLICT", {
					message:
						booking.status === "paid" || booking.status === "completed"
							? "This booking is already paid, so your answers can no longer be changed. BOQ staff will correct anything during your assessment."
							: `This booking is ${booking.status.replaceAll("_", " ")}, so its answers can no longer be changed.`,
				})
			}

			const [item] = await tx
				.select({
					id: bookingItems.id,
					serviceId: bookingItems.serviceId,
					serviceName: services.name,
				})
				.from(bookingItems)
				.innerJoin(services, eq(services.id, bookingItems.serviceId))
				.where(
					and(eq(bookingItems.id, input.bookingItemId), eq(bookingItems.bookingId, input.bookingId))
				)
				.limit(1)
			if (!item) {
				throw new ORPCError("NOT_FOUND", { message: "Booking item not found" })
			}

			const prepared = await preparer.prepare(tx, {
				serviceId: item.serviceId,
				serviceName: item.serviceName,
				form: { formTemplateId: input.formTemplateId, answers: input.answers },
				actorId,
				errorData: { bookingItemId: item.id },
			})
			if (!prepared) {
				throw new ORPCError("BAD_REQUEST", {
					message: `${item.serviceName} has no questionnaire to answer`,
				})
			}

			const [existing] = await tx
				.select({
					id: formSubmissions.id,
					formTemplateId: formSubmissions.formTemplateId,
					createdAt: formSubmissions.createdAt,
				})
				.from(formSubmissions)
				.where(eq(formSubmissions.bookingItemId, item.id))
				.for("update")
			if (existing) {
				await tx
					.update(formSubmissions)
					.set({ formTemplateId: prepared.formTemplateId, answers: prepared.answers })
					.where(eq(formSubmissions.id, existing.id))
			} else {
				await tx.insert(formSubmissions).values({
					bookingItemId: item.id,
					formTemplateId: prepared.formTemplateId,
					answers: prepared.answers,
					createdAt: now,
				})
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "form_submission.update",
					actorId,
					targetType: "booking_item",
					targetId: String(item.id),
					oldValue: existing ? { formTemplateId: existing.formTemplateId } : null,
					newValue: {
						formTemplateId: prepared.formTemplateId,
						answeredQuestionIds: Object.keys(prepared.answers),
					},
				},
				tx
			)
			return {
				submission: {
					bookingItemId: item.id,
					formTemplateId: prepared.formTemplateId,
					version: prepared.version,
					answers: prepared.answers,
					createdAt: existing?.createdAt ?? now,
				},
			}
		})

		if ("denied" in outcome && outcome.denied) {
			await this.recordDenial(actorId, "form_submission.update", input.bookingId, outcome.denied)
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}
		return outcome.submission
	}

	/**
	 * Mark a Booking paid (Flow C step 5, PAY-1).
	 *
	 * Called only by `PaymentService.confirm`, inside its transaction, so the
	 * Payment and the Booking change together or not at all. Locks the Booking
	 * row first. Returns false and changes nothing when the Booking can no
	 * longer be paid (for example it was cancelled while the client was at
	 * checkout); the caller then flags the Payment for review.
	 */
	async markPaid(
		tx: Transaction,
		bookingId: number,
		actorId: string | null,
		now: Date = new Date()
	): Promise<boolean> {
		const [booking] = await tx
			.select({ id: bookings.id, status: bookings.status, source: bookings.source })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.for("update")
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: `Booking "${bookingId}" was not found` })
		}
		if (!canTransition(booking.status, "paid")) {
			return false
		}

		// A paid booking keeps its slot, so the hold no longer applies.
		await tx
			.update(bookings)
			.set({ status: "paid", holdExpiresAt: null, updatedAt: now })
			.where(eq(bookings.id, bookingId))

		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: "booking.paid",
				actorId,
				targetType: "booking",
				targetId: String(bookingId),
				oldValue: { status: booking.status },
				newValue: { status: "paid" },
			},
			tx
		)
		return true
	}

	/**
	 * Check a client in at one Location (PRC-1, state machine 5.2).
	 *
	 * Locks the Booking, then its items at that Location. Annex B: no service
	 * is rendered unless payment is completed, so nothing changes unless the
	 * Booking is `paid`. Items already past `booked` are left as they are, so
	 * scanning the same QR twice is harmless. Runs in the caller's transaction.
	 */
	async checkInItems(
		tx: Transaction,
		bookingId: number,
		locationId: number,
		actorId: string,
		now: Date = new Date()
	): Promise<CheckInResult> {
		const [booking] = await tx
			.select({ id: bookings.id, status: bookings.status, source: bookings.source })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.for("update")
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: `Booking "${bookingId}" was not found` })
		}

		const items = await tx
			.select({ id: bookingItems.id, status: bookingItems.status })
			.from(bookingItems)
			.where(and(eq(bookingItems.bookingId, bookingId), eq(bookingItems.locationId, locationId)))
			.orderBy(asc(bookingItems.id))
			.for("update")
		this.refuseLegacyHistory(booking)
		if (items.length === 0) {
			return { ok: false, reason: "no_items_here" }
		}
		if (booking.status !== "paid") {
			return { ok: false, reason: "payment_required", bookingStatus: booking.status }
		}

		const toCheckIn = items.filter(item => canTransitionItem(item.status, "checked_in"))
		for (const item of toCheckIn) {
			await tx
				.update(bookingItems)
				.set({ status: "checked_in", updatedAt: now })
				.where(eq(bookingItems.id, item.id))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking_item.check_in",
					actorId,
					targetType: "booking_item",
					targetId: String(item.id),
					oldValue: { status: item.status },
					newValue: { status: "checked_in" },
				},
				tx
			)
		}

		return {
			ok: true,
			bookingItemIds: items.map(item => item.id),
			checkedInIds: toCheckIn.map(item => item.id),
		}
	}

	/**
	 * Move one Booking Item along state machine 5.2 (PRC-1).
	 *
	 * Locks the item, refuses any move that is not an arrow in the machine or
	 * that starts from a status the caller does not expect, then writes the
	 * item and its Audit Entry in the caller's transaction. Asking for
	 * `cleared` from `in_assessment` gives `pending_head_approval` instead when
	 * the Service has `requires_approval`. Returns the status actually set.
	 */
	async transitionItem(
		tx: Transaction,
		bookingItemId: number,
		to: BookingItemStatus,
		options: { actorId: string; allowedFrom: readonly BookingItemStatus[]; now?: Date }
	): Promise<{ from: BookingItemStatus; to: BookingItemStatus }> {
		const now = options.now ?? new Date()
		const [item] = await tx
			.select({
				id: bookingItems.id,
				status: bookingItems.status,
				bookingId: bookingItems.bookingId,
				serviceId: bookingItems.serviceId,
			})
			.from(bookingItems)
			.where(eq(bookingItems.id, bookingItemId))
			.for("update")
		if (!item) {
			throw new ORPCError("NOT_FOUND", { message: `Booking item "${bookingItemId}" was not found` })
		}

		let target = to
		if (to === "cleared" && item.status === "in_assessment") {
			const [service] = await tx
				.select({ requiresApproval: services.requiresApproval })
				.from(services)
				.where(eq(services.id, item.serviceId))
			if (service?.requiresApproval) target = "pending_head_approval"
		}

		if (!options.allowedFrom.includes(item.status) || !canTransitionItem(item.status, target)) {
			throw new ORPCError("CONFLICT", {
				message: `This item is ${item.status.replaceAll("_", " ")} and cannot be moved to ${target.replaceAll("_", " ")}`,
			})
		}

		await tx
			.update(bookingItems)
			.set({ status: target, updatedAt: now })
			.where(eq(bookingItems.id, item.id))

		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: `booking_item.${target}`,
				actorId: options.actorId,
				targetType: "booking_item",
				targetId: String(item.id),
				oldValue: { status: item.status },
				newValue: { status: target },
			},
			tx
		)

		if (target === "returned" || target === "rejected") {
			await NotificationService.enqueue(
				tx,
				item.bookingId,
				target === "returned" ? "assessment_returned" : "assessment_rejected",
				`booking-item:${item.id}:${target}:${now.toISOString()}`
			)
		}
		return { from: item.status, to: target }
	}

	/**
	 * Override a Booking Item outside the normal state machine (PRC-3, Annex A:
	 * the Module Admin may override). Only `rejected` to `cleared` is allowed,
	 * and only while the Booking is `paid` or `completed`: an item of a
	 * cancelled, forfeited or refunded Booking stays rejected. A `completed`
	 * Booking (every other item already final) is reopened to `paid`, so it
	 * completes again once this item's document is issued.
	 *
	 * Locks the Booking, then the item (the same order as check-in and
	 * document issuance, so they cannot deadlock), writes both, and records the
	 * before and after state with the mandatory reason in the caller's
	 * transaction.
	 */
	async overrideItem(
		tx: Transaction,
		bookingItemId: number,
		to: BookingItemStatus,
		options: { actorId: string; reason: string; now?: Date }
	): Promise<{ from: BookingItemStatus; to: BookingItemStatus }> {
		const now = options.now ?? new Date()
		const reason = options.reason.trim()
		if (!reason) {
			throw new ORPCError("BAD_REQUEST", { message: "An override needs a reason" })
		}
		const notFound = `Booking item "${bookingItemId}" was not found`

		const [found] = await tx
			.select({ bookingId: bookingItems.bookingId })
			.from(bookingItems)
			.where(eq(bookingItems.id, bookingItemId))
			.limit(1)
		if (!found) {
			throw new ORPCError("NOT_FOUND", { message: notFound })
		}
		const [booking] = await tx
			.select({ id: bookings.id, status: bookings.status, source: bookings.source })
			.from(bookings)
			.where(eq(bookings.id, found.bookingId))
			.for("update")
		const [item] = await tx
			.select({ id: bookingItems.id, status: bookingItems.status })
			.from(bookingItems)
			.where(eq(bookingItems.id, bookingItemId))
			.for("update")
		if (!booking || !item) {
			throw new ORPCError("NOT_FOUND", { message: notFound })
		}
		this.refuseLegacyHistory(booking)
		if (!canOverrideItem(item.status, to)) {
			throw new ORPCError("CONFLICT", {
				message: `This item is ${item.status.replaceAll("_", " ")}; only a rejected item can be overridden to cleared`,
			})
		}
		if (booking.status !== "paid" && booking.status !== "completed") {
			throw new ORPCError("CONFLICT", {
				message: `This booking is ${booking.status.replaceAll("_", " ")}, so its items can no longer be overridden`,
			})
		}

		await tx
			.update(bookingItems)
			.set({ status: to, updatedAt: now })
			.where(eq(bookingItems.id, item.id))
		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: "booking_item.override",
				actorId: options.actorId,
				targetType: "booking_item",
				targetId: String(item.id),
				oldValue: { status: item.status },
				newValue: { status: to },
				reason,
			},
			tx
		)

		// The item is open again, so a completed Booking is not complete any more.
		if (booking.status === "completed") {
			await tx
				.update(bookings)
				.set({ status: "paid", updatedAt: now })
				.where(eq(bookings.id, booking.id))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.reopened",
					actorId: options.actorId,
					targetType: "booking",
					targetId: String(booking.id),
					oldValue: { status: "completed" },
					newValue: { status: "paid" },
					reason,
				},
				tx
			)
		}
		return { from: item.status, to }
	}

	/**
	 * Complete a paid Booking once every item is final (state machine 5.1:
	 * `paid` to `completed` when each item is `issued`, `rejected` or
	 * `no_show`). Called by `DocumentService.issue` in its transaction (CRT-1).
	 * Returns false and changes nothing while any item is still open, or when
	 * the Booking is not `paid`.
	 */
	async completeIfAllItemsFinal(
		tx: Transaction,
		bookingId: number,
		actorId: string | null,
		now: Date = new Date()
	): Promise<boolean> {
		const [booking] = await tx
			.select({ id: bookings.id, status: bookings.status, source: bookings.source })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.for("update")
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: `Booking "${bookingId}" was not found` })
		}

		// Locked too, so no item changes between this check and the update.
		const items = await tx
			.select({ status: bookingItems.status })
			.from(bookingItems)
			.where(eq(bookingItems.bookingId, bookingId))
			.orderBy(asc(bookingItems.id))
			.for("update")
		if (items.length === 0 || !items.every(item => isTerminalItem(item.status))) return false
		if (!canTransition(booking.status, "completed")) return false

		await tx
			.update(bookings)
			.set({ status: "completed", updatedAt: now })
			.where(eq(bookings.id, bookingId))
		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: "booking.completed",
				actorId,
				targetType: "booking",
				targetId: String(bookingId),
				oldValue: { status: booking.status },
				newValue: { status: "completed" },
			},
			tx
		)
		return true
	}

	/**
	 * The caller's one Booking awaiting payment, or null (BKG-2). The client
	 * dashboard shows it with Pay now, Pay at the office and Cancel.
	 */
	async findUnpaid(actorId: string | null): Promise<Booking | null> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to view your bookings" })
		}
		const [unpaid] = await db
			.select({ id: bookings.id })
			.from(bookings)
			.where(and(eq(bookings.clientId, actorId), eq(bookings.status, "pending_payment")))
			.limit(1)
		return unpaid ? this.loadBooking(db, unpaid.id) : null
	}

	/**
	 * The client cancels their own unpaid Booking (BKG-2, `bookings.own:cancel`).
	 *
	 * Someone else's Booking answers exactly like a missing one, so ids cannot
	 * be probed; the attempt is audited as denied. Refused while a Payment for
	 * it is still in flight, because the money may already be on its way.
	 */
	async cancelOwn(
		bookingId: number,
		actorId: string | null,
		now: Date = new Date()
	): Promise<Booking> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to cancel a booking" })
		}

		const denied = await db.transaction(async tx => {
			const [owned] = await tx
				.select({ clientId: bookings.clientId, status: bookings.status })
				.from(bookings)
				.where(eq(bookings.id, bookingId))
				.for("update")
			if (!owned || owned.clientId !== actorId) {
				return owned ? "not_owner" : "not_found"
			}
			if (owned.status !== "pending_payment") {
				throw new ORPCError("CONFLICT", {
					message: "Only a booking that is awaiting payment can be cancelled",
				})
			}
			if (await this.hasPaymentInFlight(tx, bookingId, now)) {
				throw new ORPCError("CONFLICT", {
					message:
						"A payment for this booking is still being processed. Please wait for it to finish before cancelling.",
				})
			}
			await this.cancel(tx, bookingId, "client_cancelled", { actorId, now })
			return null
		})

		if (denied) {
			await this.recordDenial(actorId, "booking.cancel", bookingId, denied)
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}
		return this.loadBooking(db, bookingId)
	}

	/**
	 * The client will pay at the BOQ cashier (BKG-2). The hold stops applying;
	 * the expiry job cancels the Booking as `no_show` if it is still unpaid
	 * when the arrival cutoff passes. Choosing it twice changes nothing.
	 */
	async choosePayOnsite(
		bookingId: number,
		actorId: string | null,
		now: Date = new Date()
	): Promise<Booking> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to change how you pay" })
		}

		const denied = await db.transaction(async tx => {
			const [owned] = await tx
				.select({
					clientId: bookings.clientId,
					status: bookings.status,
					payOnsite: bookings.payOnsite,
					holdExpiresAt: bookings.holdExpiresAt,
				})
				.from(bookings)
				.where(eq(bookings.id, bookingId))
				.for("update")
			if (!owned || owned.clientId !== actorId) {
				return owned ? "not_owner" : "not_found"
			}
			if (owned.status !== "pending_payment") {
				throw new ORPCError("CONFLICT", { message: "This booking is not awaiting payment" })
			}
			if (owned.payOnsite) return null

			await tx
				.update(bookings)
				.set({ payOnsite: true, holdExpiresAt: null, updatedAt: now })
				.where(eq(bookings.id, bookingId))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.pay_onsite",
					actorId,
					targetType: "booking",
					targetId: String(bookingId),
					oldValue: {
						payOnsite: false,
						holdExpiresAt: owned.holdExpiresAt?.toISOString() ?? null,
					},
					newValue: { payOnsite: true, holdExpiresAt: null },
				},
				tx
			)
			return null
		})

		if (denied) {
			await this.recordDenial(actorId, "booking.pay_onsite", bookingId, denied)
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}
		return this.loadBooking(db, bookingId)
	}

	/**
	 * BKG-5: moves one `booked` item in a `pending_payment` or `paid` Booking
	 * to another active, non-full Schedule Slot for the same Service and Location.
	 *
	 * Refused (409) when the Policy `booking.client_reschedule_enabled` is off (RON-291).
	 * Enforces `booking.max_reschedules` and `booking.reschedule_min_hours_before`,
	 * locks both slots in ascending `id` order (`Flow B`), adjusts both `booked_count`
	 * values, increments `booking_items.reschedule_count`, records an audit entry,
	 * and queues a `"booking_rescheduled"` notification. Existing payments are
	 * never modified.
	 */
	async rescheduleItem(
		input: RescheduleBookingItemInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<Booking> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to reschedule an appointment" })
		}

		const [clientRescheduleEnabled, maxReschedules, minHoursBefore] = await Promise.all([
			this.policyService.get("booking.client_reschedule_enabled"),
			this.policyService.get("booking.max_reschedules"),
			this.policyService.get("booking.reschedule_min_hours_before"),
		])

		// RON-291 (R113): admins can turn self-reschedule off. Staff reschedule
		// (staffRescheduleItem, bookings.all:reschedule) does not read this policy.
		if (!clientRescheduleEnabled) {
			throw new ORPCError("CONFLICT", {
				message: "Rescheduling online is turned off. Contact BOQ to move your appointment.",
			})
		}

		const denied = await db.transaction(async tx => {
			const [owned] = await tx
				.select({
					id: bookings.id,
					clientId: bookings.clientId,
					status: bookings.status,
				})
				.from(bookings)
				.where(eq(bookings.id, input.bookingId))
				.for("update")

			if (!owned || owned.clientId !== actorId) {
				return owned ? ("not_owner" as const) : ("not_found" as const)
			}

			if (owned.status !== "pending_payment" && owned.status !== "paid") {
				throw new ORPCError("CONFLICT", {
					message: "Only bookings that are awaiting payment or paid can be rescheduled",
				})
			}

			const [item] = await tx
				.select()
				.from(bookingItems)
				.where(and(eq(bookingItems.id, input.bookingItemId), eq(bookingItems.bookingId, owned.id)))
				.for("update")

			if (!item) {
				throw new ORPCError("NOT_FOUND", { message: "Booking item not found" })
			}

			if (item.status !== "booked") {
				throw new ORPCError("CONFLICT", {
					message: "Only booked items can be rescheduled",
				})
			}

			if (input.scheduleSlotId === item.scheduleSlotId) {
				throw new ORPCError("BAD_REQUEST", {
					message: "Choose a different schedule slot to reschedule",
				})
			}

			if (item.rescheduleCount >= maxReschedules) {
				throw new ORPCError("CONFLICT", {
					message:
						maxReschedules === 0
							? "Rescheduling is currently disabled by booking policy (maximum 0 reschedules)"
							: `This item has reached the maximum of ${maxReschedules} ${maxReschedules === 1 ? "reschedule" : "reschedules"}`,
				})
			}

			// Flow B: lock both old and new schedule slots in ascending id order.
			const slotIdsToLock = [item.scheduleSlotId, input.scheduleSlotId].sort((a, b) => a - b)
			const lockedSlots = await tx
				.select()
				.from(scheduleSlots)
				.where(inArray(scheduleSlots.id, slotIdsToLock))
				.orderBy(asc(scheduleSlots.id))
				.for("update")

			const slotById = new Map(lockedSlots.map(row => [row.id, row]))
			const oldSlot = slotById.get(item.scheduleSlotId)
			const newSlot = slotById.get(input.scheduleSlotId)

			if (!oldSlot || !newSlot) {
				throw new ORPCError("NOT_FOUND", { message: "Schedule slot not found" })
			}

			const msUntilCurrentSlot = oldSlot.startsAt.getTime() - now.getTime()
			if (msUntilCurrentSlot < minHoursBefore * MS_PER_HOUR) {
				throw new ORPCError("CONFLICT", {
					message: `Appointments can only be rescheduled at least ${minHoursBefore} ${minHoursBefore === 1 ? "hour" : "hours"} before the scheduled start time`,
				})
			}

			if (newSlot.serviceId !== item.serviceId || newSlot.locationId !== item.locationId) {
				throw new ORPCError("BAD_REQUEST", {
					message: "Rescheduling must use a slot for the same service and location",
				})
			}

			const refuseSlot = (message: string) =>
				new ORPCError("CONFLICT", { message, data: { scheduleSlotId: newSlot.id } })

			if (newSlot.isDisabled) {
				throw refuseSlot("The chosen schedule slot is closed")
			}
			if (newSlot.startsAt.getTime() <= now.getTime()) {
				throw refuseSlot("The chosen schedule slot has already started")
			}
			if (newSlot.bookedCount >= newSlot.capacity) {
				throw refuseSlot("The chosen schedule slot is full")
			}

			const nextRescheduleCount = item.rescheduleCount + 1

			await tx
				.update(scheduleSlots)
				.set({
					bookedCount: sql`greatest(${scheduleSlots.bookedCount} - 1, 0)`,
					updatedAt: now,
				})
				.where(eq(scheduleSlots.id, oldSlot.id))

			await tx
				.update(scheduleSlots)
				.set({
					bookedCount: sql`${scheduleSlots.bookedCount} + 1`,
					updatedAt: now,
				})
				.where(eq(scheduleSlots.id, newSlot.id))

			await tx
				.update(bookingItems)
				.set({
					scheduleSlotId: newSlot.id,
					rescheduleCount: nextRescheduleCount,
					updatedAt: now,
				})
				.where(eq(bookingItems.id, item.id))

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking_item.reschedule",
					actorId,
					targetType: "booking_item",
					targetId: String(item.id),
					oldValue: {
						bookingId: owned.id,
						scheduleSlotId: oldSlot.id,
						startsAt: oldSlot.startsAt.toISOString(),
						endsAt: oldSlot.endsAt.toISOString(),
						rescheduleCount: item.rescheduleCount,
					},
					newValue: {
						bookingId: owned.id,
						scheduleSlotId: newSlot.id,
						startsAt: newSlot.startsAt.toISOString(),
						endsAt: newSlot.endsAt.toISOString(),
						rescheduleCount: nextRescheduleCount,
					},
				},
				tx
			)

			await NotificationService.enqueue(
				tx,
				owned.id,
				"booking_rescheduled",
				`booking-item:${item.id}:rescheduled:${nextRescheduleCount}`
			)

			return null
		})

		if (denied) {
			await this.recordDenial(actorId, "booking_item.reschedule", input.bookingId, denied)
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}

		return this.loadBooking(db, input.bookingId)
	}

	/**
	 * Cancel an unpaid Booking and give back one place in each item's slot, in
	 * the caller's transaction (BKG-2, state machine 5.1).
	 *
	 * Locks the Booking row first and re-reads its status, so a Booking that
	 * another run (or a payment) already moved on is left alone: returns false
	 * and changes nothing. That is what makes a second, concurrent expiry run
	 * cancel nothing and release nothing. A null actor is the System (the
	 * expiry job); its audit entry has no actor and names the job.
	 */
	async cancel(
		tx: Transaction,
		bookingId: number,
		reason: BookingCancelReason,
		options: { actorId: string | null; now?: Date }
	): Promise<boolean> {
		const now = options.now ?? new Date()
		const [booking] = await tx
			.select({ id: bookings.id, status: bookings.status, source: bookings.source })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.for("update")
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: `Booking "${bookingId}" was not found` })
		}
		if (!canTransition(booking.status, "cancelled")) return false

		const items = await tx
			.select({ id: bookingItems.id, scheduleSlotId: bookingItems.scheduleSlotId })
			.from(bookingItems)
			.where(eq(bookingItems.bookingId, bookingId))
			.orderBy(asc(bookingItems.scheduleSlotId), asc(bookingItems.id))

		await tx
			.update(bookings)
			.set({
				status: "cancelled",
				cancelReason: reason,
				cancelledAt: now,
				holdExpiresAt: null,
				updatedAt: now,
			})
			.where(eq(bookings.id, bookingId))

		// One place back per item. Slots are updated in id order, so two
		// cancellations sharing slots always lock them in the same order. The
		// count is computed by the database on the locked row, never below zero.
		for (const item of items) {
			await tx
				.update(scheduleSlots)
				.set({
					bookedCount: sql`greatest(${scheduleSlots.bookedCount} - 1, 0)`,
					updatedAt: now,
				})
				.where(eq(scheduleSlots.id, item.scheduleSlotId))
		}

		await this.auditService.record(
			{
				domain: options.actorId ? AUDIT_DOMAIN_BOOKINGS : AUDIT_DOMAIN_BOOKING_EXPIRY,
				action: "booking.cancelled",
				actorId: options.actorId,
				targetType: "booking",
				targetId: String(bookingId),
				oldValue: { status: booking.status },
				newValue: {
					status: "cancelled",
					cancelReason: reason,
					releasedScheduleSlotIds: items.map(item => item.scheduleSlotId),
				},
			},
			tx
		)
		await NotificationService.enqueue(
			tx,
			bookingId,
			"booking_cancelled",
			`booking:${bookingId}:cancelled`
		)
		return true
	}

	/**
	 * BKG-8: staff with `bookings.all:reschedule` move one `booked` item of a
	 * `pending_payment` or `paid` Booking to another slot of the same Service
	 * and Location, outside the client's limits: neither
	 * `booking.max_reschedules` nor `booking.reschedule_min_hours_before`
	 * applies, the client's `reschedule_count` is left alone, and the current
	 * slot may be disabled or blocked (the usual reason for moving). The new
	 * slot must be open, not started and not full. A reason is required.
	 *
	 * Both slots are locked in id order and both counts adjusted in one
	 * transaction; audited as `booking_item.staff_reschedule` with the reason
	 * and before and after; the client is notified. The caller checks Scope.
	 */
	async staffRescheduleItem(
		input: { bookingId: number; bookingItemId: number; scheduleSlotId: number; reason: string },
		staffId: string,
		now: Date = new Date()
	): Promise<void> {
		await db.transaction(async tx => {
			const [booking] = await tx
				.select({ id: bookings.id, status: bookings.status })
				.from(bookings)
				.where(eq(bookings.id, input.bookingId))
				.for("update")
			if (!booking) throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
			if (booking.status !== "pending_payment" && booking.status !== "paid") {
				throw new ORPCError("CONFLICT", {
					message: "Only a booking that is awaiting payment or paid can be rescheduled",
				})
			}
			const [item] = await tx
				.select()
				.from(bookingItems)
				.where(
					and(eq(bookingItems.id, input.bookingItemId), eq(bookingItems.bookingId, booking.id))
				)
				.for("update")
			if (!item) throw new ORPCError("NOT_FOUND", { message: "Booking item not found" })
			if (item.status !== "booked") {
				throw new ORPCError("CONFLICT", {
					message: "Only a service that has not been checked in yet can be rescheduled",
				})
			}
			if (input.scheduleSlotId === item.scheduleSlotId) {
				throw new ORPCError("BAD_REQUEST", { message: "Choose a different slot" })
			}

			const lockedSlots = await tx
				.select()
				.from(scheduleSlots)
				.where(inArray(scheduleSlots.id, [item.scheduleSlotId, input.scheduleSlotId]))
				.orderBy(asc(scheduleSlots.id))
				.for("update")
			const oldSlot = lockedSlots.find(slot => slot.id === item.scheduleSlotId)
			const newSlot = lockedSlots.find(slot => slot.id === input.scheduleSlotId)
			if (!oldSlot || !newSlot) {
				throw new ORPCError("NOT_FOUND", { message: "Schedule slot not found" })
			}
			if (newSlot.serviceId !== item.serviceId || newSlot.locationId !== item.locationId) {
				throw new ORPCError("BAD_REQUEST", {
					message: "Choose a slot for the same service at the same location",
				})
			}
			const refuseSlot = (message: string) =>
				new ORPCError("CONFLICT", { message, data: { scheduleSlotId: newSlot.id } })
			if (newSlot.isDisabled) throw refuseSlot("The chosen slot is closed or its date is blocked")
			if (newSlot.startsAt.getTime() <= now.getTime()) {
				throw refuseSlot("The chosen slot has already started")
			}
			if (newSlot.bookedCount >= newSlot.capacity) {
				throw refuseSlot(
					"The chosen slot is full. Choose another slot, or raise its capacity in Schedules first."
				)
			}

			await tx
				.update(scheduleSlots)
				.set({ bookedCount: sql`greatest(${scheduleSlots.bookedCount} - 1, 0)`, updatedAt: now })
				.where(eq(scheduleSlots.id, oldSlot.id))
			await tx
				.update(scheduleSlots)
				.set({ bookedCount: sql`${scheduleSlots.bookedCount} + 1`, updatedAt: now })
				.where(eq(scheduleSlots.id, newSlot.id))
			await tx
				.update(bookingItems)
				.set({ scheduleSlotId: newSlot.id, updatedAt: now })
				.where(eq(bookingItems.id, item.id))

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking_item.staff_reschedule",
					actorId: staffId,
					targetType: "booking_item",
					targetId: String(item.id),
					reason: input.reason,
					oldValue: {
						bookingId: booking.id,
						scheduleSlotId: oldSlot.id,
						startsAt: oldSlot.startsAt.toISOString(),
						endsAt: oldSlot.endsAt.toISOString(),
						slotDisabled: oldSlot.isDisabled,
						rescheduleCount: item.rescheduleCount,
					},
					newValue: {
						bookingId: booking.id,
						scheduleSlotId: newSlot.id,
						startsAt: newSlot.startsAt.toISOString(),
						endsAt: newSlot.endsAt.toISOString(),
						// The client's own limit is not used up by a staff move.
						rescheduleCount: item.rescheduleCount,
						reason: input.reason,
					},
				},
				tx
			)
			await NotificationService.enqueue(
				tx,
				booking.id,
				"booking_rescheduled",
				`booking-item:${item.id}:staff-rescheduled:${newSlot.id}:${now.getTime()}`
			)
		})
	}

	/**
	 * BKG-8 override: reinstate a `cancelled` Booking. It awaits payment again
	 * with a new hold, and each item takes its place back in its slot (a slot
	 * may go over capacity; the override is the staff member's decision).
	 * Refused when a slot is closed or has started, when the client already
	 * has another booking awaiting payment, or when a payment for this Booking
	 * already succeeded (that is resolved in Payment exceptions). Audited as
	 * `booking.override.reinstate` with the reason; the client is notified.
	 * The caller checks `bookings.all:override` and Scope.
	 */
	async overrideReinstate(
		bookingId: number,
		reason: string,
		staffId: string,
		now: Date = new Date()
	): Promise<void> {
		const holdMinutes = await this.policyService.get("booking.hold_minutes")

		await db.transaction(async tx => {
			const [owner] = await tx
				.select({ clientId: bookings.clientId })
				.from(bookings)
				.where(eq(bookings.id, bookingId))
				.limit(1)
			if (!owner) throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
			// Same lock order as create: client, booking, then slots.
			await tx
				.select({ id: users.id })
				.from(users)
				.where(eq(users.id, owner.clientId))
				.for("update")
			const [booking] = await tx
				.select()
				.from(bookings)
				.where(eq(bookings.id, bookingId))
				.for("update")
			if (!booking || !canOverride(booking.status, "pending_payment")) {
				throw new ORPCError("CONFLICT", { message: "Only a cancelled booking can be reinstated" })
			}

			const [unpaid] = await tx
				.select({ referenceNumber: bookings.referenceNumber })
				.from(bookings)
				.where(and(eq(bookings.clientId, booking.clientId), eq(bookings.status, "pending_payment")))
				.limit(1)
			if (unpaid) {
				throw new ORPCError("CONFLICT", {
					message: `The client has another booking awaiting payment (${unpaid.referenceNumber}). It must be paid or cancelled first.`,
				})
			}
			const [paidAlready] = await tx
				.select({ id: payments.id })
				.from(payments)
				.where(and(eq(payments.bookingId, bookingId), eq(payments.status, "succeeded")))
				.limit(1)
			if (paidAlready) {
				throw new ORPCError("CONFLICT", {
					message:
						"A payment for this booking already succeeded. Resolve it in Payment exceptions instead.",
				})
			}

			const items = await tx
				.select({ id: bookingItems.id, scheduleSlotId: bookingItems.scheduleSlotId })
				.from(bookingItems)
				.where(eq(bookingItems.bookingId, bookingId))
				.orderBy(asc(bookingItems.scheduleSlotId), asc(bookingItems.id))
			if (items.length === 0) {
				throw new ORPCError("CONFLICT", { message: "This booking has no service to reinstate" })
			}
			const slots = await tx
				.select()
				.from(scheduleSlots)
				.where(inArray(scheduleSlots.id, [...new Set(items.map(item => item.scheduleSlotId))]))
				.orderBy(asc(scheduleSlots.id))
				.for("update")
			for (const slot of slots) {
				if (slot.isDisabled || slot.startsAt.getTime() <= now.getTime()) {
					throw new ORPCError("CONFLICT", {
						message:
							"A slot of this booking is closed or has already started, so it cannot be reinstated. Ask the client to book again.",
						data: { scheduleSlotId: slot.id },
					})
				}
			}

			for (const item of items) {
				await tx
					.update(scheduleSlots)
					.set({ bookedCount: sql`${scheduleSlots.bookedCount} + 1`, updatedAt: now })
					.where(eq(scheduleSlots.id, item.scheduleSlotId))
			}
			const holdExpiresAt = new Date(now.getTime() + holdMinutes * MS_PER_MINUTE)
			await tx
				.update(bookings)
				.set({
					status: "pending_payment",
					holdExpiresAt,
					payOnsite: false,
					cancelReason: null,
					cancelledAt: null,
					updatedAt: now,
				})
				.where(eq(bookings.id, bookingId))

			const overCapacity = slots.filter(slot => {
				const taken = items.filter(item => item.scheduleSlotId === slot.id).length
				return slot.bookedCount + taken > slot.capacity
			})
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.override.reinstate",
					actorId: staffId,
					targetType: "booking",
					targetId: String(bookingId),
					reason,
					oldValue: {
						status: booking.status,
						cancelReason: booking.cancelReason,
						cancelledAt: booking.cancelledAt?.toISOString() ?? null,
					},
					newValue: {
						status: "pending_payment",
						holdExpiresAt: holdExpiresAt.toISOString(),
						retakenScheduleSlotIds: items.map(item => item.scheduleSlotId),
						overCapacityScheduleSlotIds: overCapacity.map(slot => slot.id),
						reason,
					},
				},
				tx
			)
			await NotificationService.enqueue(
				tx,
				bookingId,
				"booking_reinstated",
				`booking:${bookingId}:reinstated:${now.getTime()}`
			)
		})
	}

	/**
	 * BKG-8 override: cancel a `paid` Booking with a reason
	 * (`cancel_reason = staff_override`). Only while every item is still
	 * `booked` (nothing has been served); each item's place is released.
	 * Refunding the payment is PAY-7's, outside this override. Audited as
	 * `booking.override.cancel` with the reason; the client is notified.
	 * The caller checks `bookings.all:override` and Scope.
	 */
	async overrideCancel(
		bookingId: number,
		reason: string,
		staffId: string,
		now: Date = new Date()
	): Promise<void> {
		await db.transaction(async tx => {
			const [booking] = await tx
				.select()
				.from(bookings)
				.where(eq(bookings.id, bookingId))
				.for("update")
			if (!booking) throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
			if (!canOverride(booking.status, "cancelled")) {
				throw new ORPCError("CONFLICT", {
					message:
						"Only a paid booking can be cancelled by override. An unpaid one can be left to expire or cancelled by the client.",
				})
			}
			const items = await tx
				.select({
					id: bookingItems.id,
					scheduleSlotId: bookingItems.scheduleSlotId,
					status: bookingItems.status,
				})
				.from(bookingItems)
				.where(eq(bookingItems.bookingId, bookingId))
				.orderBy(asc(bookingItems.scheduleSlotId), asc(bookingItems.id))
			if (items.some(item => item.status !== "booked")) {
				throw new ORPCError("CONFLICT", {
					message:
						"A service of this booking has already been checked in or processed, so it cannot be cancelled.",
				})
			}

			await tx
				.update(bookings)
				.set({
					status: "cancelled",
					cancelReason: "staff_override",
					cancelledAt: now,
					holdExpiresAt: null,
					updatedAt: now,
				})
				.where(eq(bookings.id, bookingId))
			// One place back per item, slots in id order (as in cancel).
			for (const item of items) {
				await tx
					.update(scheduleSlots)
					.set({
						bookedCount: sql`greatest(${scheduleSlots.bookedCount} - 1, 0)`,
						updatedAt: now,
					})
					.where(eq(scheduleSlots.id, item.scheduleSlotId))
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.override.cancel",
					actorId: staffId,
					targetType: "booking",
					targetId: String(bookingId),
					reason,
					oldValue: { status: booking.status },
					newValue: {
						status: "cancelled",
						cancelReason: "staff_override",
						releasedScheduleSlotIds: items.map(item => item.scheduleSlotId),
						reason,
					},
				},
				tx
			)
			await NotificationService.enqueue(
				tx,
				bookingId,
				"booking_cancelled",
				// Its own key: an earlier cancellation of this Booking already used the plain one.
				`booking:${bookingId}:override-cancelled:${now.getTime()}`
			)
		})
	}

	/** RON-297: the Expedite Policy values the expedite date rule reads (TOR R111). */
	async expediteDateRules(): Promise<ExpediteDateRules> {
		const [enabled, shortNoticeHours, maxDaysAhead] = await Promise.all([
			this.policyService.get("booking.expedite_enabled"),
			this.policyService.get("booking.expedite_short_notice_hours"),
			this.policyService.get("booking.expedite_max_days_ahead"),
		])
		return { enabled, shortNoticeHours, maxDaysAhead }
	}

	/**
	 * RON-297: every date of one Manila month for a Service at a Location,
	 * classified by `classifyExpediteDate` (@repo/contracts). The client's
	 * calendar reads this; `requestExpedite` applies the same rule to one date.
	 * An inactive Service or Location answers 404.
	 */
	async expediteDates(input: ExpediteDatesRequest, now: Date = new Date()): Promise<ExpediteDates> {
		const rules = await this.expediteDateRules()
		const [service] = await db
			.select({ isActive: services.isActive })
			.from(services)
			.where(eq(services.id, input.serviceId))
			.limit(1)
		const [location] = await db
			.select({ isActive: locations.isActive })
			.from(locations)
			.where(eq(locations.id, input.locationId))
			.limit(1)
		if (!service?.isActive || !location?.isActive) {
			throw new ORPCError("NOT_FOUND", { message: "This service is not offered at this location" })
		}

		const { start, end } = manilaMonthRange(input.month)
		const slots = await loadExpediteSlots(db, input.serviceId, input.locationId, start, end)
		const byDate = new Map<string, ExpediteDateSlot[]>()
		for (const slot of slots) {
			const date = manilaDateOf(slot.startsAt)
			byDate.set(date, [...(byDate.get(date) ?? []), slot])
		}

		const today = manilaDateOf(now)
		const lastDate = manilaDateOf(new Date(end.getTime() - 1))
		return {
			month: input.month,
			today,
			...rules,
			dates: eachDate(`${input.month}-01`, lastDate).map(date => ({
				date,
				...classifyExpediteDate({ date, today, now, slots: byDate.get(date) ?? [], rules }),
			})),
		}
	}

	/**
	 * BKG-6: a client asks for a date that has no open slot for a Service at a
	 * Location. Creates a Booking with `kind = expedite` in `pending_approval`
	 * and its `expedite_requests` row. It has no Booking Item and takes no place
	 * in any slot until staff approve it (`approveExpedite`).
	 *
	 * RON-297: clients only (a staff account gets 403). The date must be
	 * requestable under the one expedite date rule (`classifyExpediteDate` in
	 * @repo/contracts, the same rule `expediteDates` serves to the calendar):
	 * a past date or one beyond `booking.expedite_max_days_ahead` is 400, a date
	 * with an open slot is 409 with `data.openSlots`.
	 *
	 * Refused (409) when the Policy `booking.expedite_enabled` is off, when the
	 * date still has an open slot for the Service there, when the client
	 * already has a request waiting, or (RON-250) when the client already holds
	 * an active Booking: approving would give them a second one. The typed
	 * error is `ACTIVE_BOOKING_EXISTS`, as for a checkout. A waiting request
	 * does not itself count as active. The policies and the questionnaire are
	 * checked as for a normal booking (ADM-9, FRM-2); the answers are kept on
	 * the request and become the item's Form Submission on approval. The
	 * optional travel document must be the client's own upload and is moved
	 * out of the pending folder (FRM-2b).
	 */
	async requestExpedite(
		input: RequestExpediteInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<{ bookingId: number }> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to request an expedite booking" })
		}
		const rules = await this.expediteDateRules()
		if (!rules.enabled) {
			throw new ORPCError("CONFLICT", {
				message: "Expedite requests are not being accepted right now. Choose an open slot instead.",
			})
		}
		const today = manilaDateOf(now)
		if (input.requestedDate < today) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Choose today or a later date",
				data: { field: "requestedDate" },
			})
		}
		const outOfRange = classifyExpediteDate({
			date: input.requestedDate,
			today,
			now,
			slots: [],
			rules,
		})
		if (outOfRange.status === "too_far") {
			throw new ORPCError("BAD_REQUEST", {
				message: `Choose a date within ${rules.maxDaysAhead} ${rules.maxDaysAhead === 1 ? "day" : "days"} from today`,
				data: { field: "requestedDate" },
			})
		}
		const travelDocument = input.travelDocument ?? null
		if (travelDocument && !(await this.uploads?.ownsUpload(travelDocument.fileKey, actorId))) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Upload the travel document again",
				data: { field: "travelDocument" },
			})
		}

		return db.transaction(async tx => {
			// Same lock as create: one request at a time per client, so the
			// one-waiting-request check below holds.
			const [actor] = await tx
				.select({ id: users.id, accountType: users.accountType })
				.from(users)
				.where(eq(users.id, actorId))
				.for("update")
			// RON-297: clients file expedite requests; staff decide them.
			if (actor && actor.accountType !== "client") {
				throw new ORPCError("FORBIDDEN", {
					message:
						"Expedite requests are sent by clients. Staff review them on the Expedite requests page.",
				})
			}

			const [waiting] = await tx
				.select({ referenceNumber: bookings.referenceNumber })
				.from(bookings)
				.where(and(eq(bookings.clientId, actorId), eq(bookings.status, "pending_approval")))
				.limit(1)
			if (waiting) {
				throw new ORPCError("CONFLICT", {
					message: `You already have an expedite request waiting for approval (${waiting.referenceNumber}). Wait for BOQ's decision before sending another.`,
				})
			}

			// RON-250 (R232): one active schedule per client. Checked at request
			// time so the client hears it now, and again on approval.
			const [active] = await tx
				.select({
					id: bookings.id,
					referenceNumber: bookings.referenceNumber,
					status: bookings.status,
				})
				.from(bookings)
				.where(activeBookingOf(actorId, now))
				.orderBy(sql`(${bookings.status} = 'pending_payment') desc`, desc(bookings.createdAt))
				.limit(1)
			if (active) throw activeBookingError(active, { for: "expedite" })

			const [service] = await tx
				.select()
				.from(services)
				.where(eq(services.id, input.serviceId))
				.limit(1)
			if (!service?.isActive) {
				throw new ORPCError("CONFLICT", { message: "This service is not available for booking" })
			}
			const [location] = await tx
				.select()
				.from(locations)
				.where(eq(locations.id, input.locationId))
				.limit(1)
			if (!location?.isActive) {
				throw new ORPCError("CONFLICT", { message: "This location is not taking bookings" })
			}

			// RON-297: the date must be unavailable under the one expedite date
			// rule (no open slot: none that is enabled, has room and starts after
			// the short-notice cutoff).
			const dayStart = manilaDateTimeToUtc(input.requestedDate, "00:00")
			const dayEnd = new Date(dayStart.getTime() + MS_PER_DAY)
			const daySlots = await loadExpediteSlots(tx, service.id, location.id, dayStart, dayEnd)
			const verdict = classifyExpediteDate({
				date: input.requestedDate,
				today,
				now,
				slots: daySlots,
				rules,
			})
			if (verdict.status === "available") {
				throw new ORPCError("CONFLICT", {
					message: `${service.name} still has open slots at ${location.name} on this date. Book one of them instead.`,
					data: {
						openSlots: true,
						openSlotCount: verdict.openSlotCount,
						field: "requestedDate",
					},
				})
			}

			// ADM-9, as in create.
			const accepted = new Set(input.acceptedPolicyDocumentIds)
			const applicable = await loadPoliciesForServices(tx, [service.id], manilaDateOf(now))
			const notAccepted = applicable.find(
				policy => policy.requiresAcceptance && !accepted.has(policy.id)
			)
			if (notAccepted) {
				throw new ORPCError("BAD_REQUEST", {
					message: `Please read and accept "${notAccepted.title}" before sending your request. If you already did, it was updated meanwhile: review it again.`,
				})
			}
			const acceptedPolicies = applicable.filter(policy => accepted.has(policy.id))

			// FRM-2: checked now; stored on the request until approval.
			const prepared = this.formSubmissions
				? await this.formSubmissions.prepare(tx, {
						serviceId: service.id,
						serviceName: service.name,
						form: input.form,
						actorId,
						errorData: {},
					})
				: null

			const travelDocumentKey = travelDocument
				? await this.uploads?.confirmUpload(travelDocument.fileKey, actorId, tx)
				: null

			const referenceNumber = await this.unusedReferenceNumber(tx, now)
			const [booking] = await tx
				.insert(bookings)
				.values({
					referenceNumber,
					clientId: actorId,
					status: initialStatus("expedite"),
					kind: "expedite",
					// The Service fee now; the client pays it once approved.
					totalCentavos: service.feeCentavos,
					// No place is held while waiting, so there is nothing to expire.
					holdExpiresAt: null,
					createdBy: actorId,
					createdAt: now,
				})
				.returning()
			if (!booking) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Request could not be created" })
			}

			await tx.insert(expediteRequests).values({
				bookingId: booking.id,
				serviceId: service.id,
				locationId: location.id,
				requestedDate: input.requestedDate,
				reason: input.reason,
				travelDocumentKey: travelDocumentKey ?? null,
				travelDocumentName: travelDocumentKey ? (travelDocument?.fileName ?? null) : null,
				formTemplateId: prepared?.formTemplateId ?? null,
				formAnswers: prepared?.answers ?? null,
				createdAt: now,
				updatedAt: now,
			})

			if (acceptedPolicies.length > 0) {
				await tx.insert(policyAcceptances).values(
					acceptedPolicies.map(policy => ({
						bookingId: booking.id,
						policyDocumentId: policy.id,
						clientId: actorId,
						acceptedAt: now,
					}))
				)
			}

			// The reason and the document stay out of the audit log: they can hold
			// travel and personal details. Staff read them on the request.
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.expedite.request",
					actorId,
					targetType: "booking",
					targetId: String(booking.id),
					oldValue: null,
					newValue: {
						id: booking.id,
						referenceNumber: booking.referenceNumber,
						clientId: booking.clientId,
						status: booking.status,
						kind: booking.kind,
						serviceId: service.id,
						locationId: location.id,
						requestedDate: input.requestedDate,
						totalCentavos: booking.totalCentavos,
						hasTravelDocument: travelDocumentKey !== null && travelDocumentKey !== undefined,
						// RON-297: why the date could be requested.
						dateStatus: verdict.status,
						...(prepared ? { formTemplateId: prepared.formTemplateId } : {}),
						acceptedPolicies: acceptedPolicies.map(policy => ({
							policyDocumentId: policy.id,
							documentKey: policy.documentKey,
							version: policy.version,
						})),
					},
				},
				tx
			)
			return { bookingId: booking.id }
		})
	}

	/**
	 * BKG-6: staff approve an expedite request by assigning a slot of its
	 * Service and Location. The slot may be full: it then holds one more than
	 * its capacity. In one transaction the Booking Item is added (with the
	 * questionnaire answers kept on the request), the slot's `booked_count`
	 * goes up by one, and the Booking moves `pending_approval` →
	 * `pending_payment` with the usual hold. The client is notified.
	 *
	 * The caller checks permission and Scope first. Refused (409) once the
	 * request was decided, when the client already holds another active
	 * Booking (RON-250: unpaid, or paid with an appointment still to come; they
	 * may have booked normally while waiting), or for a slot that is disabled,
	 * started, or for another Service or Location.
	 */
	async approveExpedite(
		bookingId: number,
		scheduleSlotId: number,
		staffId: string,
		now: Date = new Date()
	): Promise<void> {
		const holdMinutes = await this.policyService.get("booking.hold_minutes")

		await db.transaction(async tx => {
			const [owner] = await tx
				.select({ clientId: bookings.clientId })
				.from(bookings)
				.where(and(eq(bookings.id, bookingId), eq(bookings.kind, "expedite")))
				.limit(1)
			if (!owner) {
				throw new ORPCError("NOT_FOUND", { message: "Expedite request not found" })
			}
			// Locks in the same order as create (client, then slots), so an
			// approval and the client's own checkout never deadlock.
			await tx
				.select({ id: users.id })
				.from(users)
				.where(eq(users.id, owner.clientId))
				.for("update")
			const [booking] = await tx
				.select()
				.from(bookings)
				.where(eq(bookings.id, bookingId))
				.for("update")
			if (!booking || booking.status !== "pending_approval") {
				throw new ORPCError("CONFLICT", {
					message: "This expedite request was already decided. Refresh the list.",
				})
			}
			const [request] = await tx
				.select()
				.from(expediteRequests)
				.where(eq(expediteRequests.bookingId, bookingId))
				.limit(1)
			if (!request) {
				throw new ORPCError("NOT_FOUND", { message: "Expedite request not found" })
			}

			// RON-250 (R232): approving must not give the client a second active Booking.
			const [active] = await tx
				.select({ referenceNumber: bookings.referenceNumber, status: bookings.status })
				.from(bookings)
				.where(activeBookingOf(booking.clientId, now))
				.orderBy(sql`(${bookings.status} = 'pending_payment') desc`, desc(bookings.createdAt))
				.limit(1)
			if (active) {
				throw new ORPCError("CONFLICT", {
					message:
						active.status === "pending_payment"
							? `The client has another booking awaiting payment (${active.referenceNumber}). It must be paid or cancelled before this request can be approved.`
							: `The client already has an upcoming appointment (${active.referenceNumber}). One active schedule per client: reject this request, or approve it after that appointment.`,
				})
			}

			const [slot] = await tx
				.select()
				.from(scheduleSlots)
				.where(eq(scheduleSlots.id, scheduleSlotId))
				.for("update")
			if (!slot || slot.serviceId !== request.serviceId || slot.locationId !== request.locationId) {
				throw new ORPCError("CONFLICT", {
					message: "Choose a slot for the requested service at the requested location.",
				})
			}
			if (slot.isDisabled) {
				throw new ORPCError("CONFLICT", {
					message: "This slot is disabled or its date is blocked. Choose another slot.",
				})
			}
			if (slot.startsAt.getTime() <= now.getTime()) {
				throw new ORPCError("CONFLICT", {
					message: "This slot has already started. Choose a later slot.",
				})
			}
			if (!canTransition(booking.status, "pending_payment")) {
				throw new ORPCError("CONFLICT", { message: "This request cannot be approved" })
			}

			const [item] = await tx
				.insert(bookingItems)
				.values({
					bookingId,
					serviceId: request.serviceId,
					scheduleSlotId: slot.id,
					locationId: request.locationId,
					// The fee shown to the client when they asked.
					feeCentavos: booking.totalCentavos,
					status: "booked",
				})
				.returning()
			if (!item) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Request could not be approved" })
			}
			if (request.formTemplateId !== null && request.formAnswers) {
				await tx.insert(formSubmissions).values({
					bookingItemId: item.id,
					formTemplateId: request.formTemplateId,
					answers: request.formAnswers,
				})
			}

			// Counted on the locked row with no capacity check: an approved
			// expedite booking may take the slot over capacity by one.
			await tx
				.update(scheduleSlots)
				.set({ bookedCount: sql`${scheduleSlots.bookedCount} + 1`, updatedAt: now })
				.where(eq(scheduleSlots.id, slot.id))

			const holdExpiresAt = new Date(now.getTime() + holdMinutes * MS_PER_MINUTE)
			await tx
				.update(bookings)
				.set({ status: "pending_payment", holdExpiresAt, updatedAt: now })
				.where(eq(bookings.id, bookingId))
			await tx
				.update(expediteRequests)
				.set({ decidedBy: staffId, decidedAt: now, updatedAt: now })
				.where(eq(expediteRequests.bookingId, bookingId))

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.expedite.approve",
					actorId: staffId,
					targetType: "booking",
					targetId: String(bookingId),
					oldValue: { status: booking.status },
					newValue: {
						status: "pending_payment",
						holdExpiresAt: holdExpiresAt.toISOString(),
						bookingItemId: item.id,
						scheduleSlotId: slot.id,
						capacity: slot.capacity,
						bookedCount: slot.bookedCount + 1,
						overCapacity: slot.bookedCount + 1 > slot.capacity,
					},
				},
				tx
			)
			await NotificationService.enqueue(
				tx,
				bookingId,
				"expedite_decision",
				`booking:${bookingId}:expedite_decision`
			)
		})
	}

	/**
	 * BKG-6: staff reject an expedite request with a reason the client sees.
	 * The Booking moves `pending_approval` → `rejected`; no slot was held, so
	 * nothing is released. The client is notified. The caller checks
	 * permission and Scope first.
	 */
	async rejectExpedite(
		bookingId: number,
		reason: string,
		staffId: string,
		now: Date = new Date()
	): Promise<void> {
		await db.transaction(async tx => {
			const [booking] = await tx
				.select()
				.from(bookings)
				.where(and(eq(bookings.id, bookingId), eq(bookings.kind, "expedite")))
				.for("update")
			if (!booking) {
				throw new ORPCError("NOT_FOUND", { message: "Expedite request not found" })
			}
			if (!canTransition(booking.status, "rejected")) {
				throw new ORPCError("CONFLICT", {
					message: "This expedite request was already decided. Refresh the list.",
				})
			}

			await tx
				.update(bookings)
				.set({ status: "rejected", holdExpiresAt: null, updatedAt: now })
				.where(eq(bookings.id, bookingId))
			await tx
				.update(expediteRequests)
				.set({ decidedBy: staffId, decidedAt: now, rejectionReason: reason, updatedAt: now })
				.where(eq(expediteRequests.bookingId, bookingId))

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.expedite.reject",
					actorId: staffId,
					targetType: "booking",
					targetId: String(bookingId),
					oldValue: { status: booking.status },
					newValue: { status: "rejected", reason },
				},
				tx
			)
			await NotificationService.enqueue(
				tx,
				bookingId,
				"expedite_decision",
				`booking:${bookingId}:expedite_decision`
			)
		})
	}

	/**
	 * PAY-7: move a Booking along the refund and forfeiture arrows of state
	 * machine 5.1 for a Refund Request. RefundRequestService calls it in its
	 * transaction, after its own checks:
	 *
	 * - `refund_requested`: a refund was filed against a `paid` Booking
	 * - `paid`: that refund was rejected, so the Booking is given back
	 * - `refunded`: the refund was settled; each place still held by a
	 *   `booked` item is released, like a cancellation. From `cancelled`
	 *   (RON-298, paid then cancelled by staff) nothing is released: the
	 *   cancellation already gave the places back
	 * - `forfeited`: a forfeiture was approved after a no-show
	 *
	 * Throws CONFLICT, changing nothing, when the Booking is not in a status
	 * that allows the move. Audited in the same transaction.
	 */
	async moveForRefund(
		tx: Transaction,
		bookingId: number,
		to: Extract<BookingStatus, "refund_requested" | "paid" | "refunded" | "forfeited">,
		options: { actorId: string; refundRequestId: number; now?: Date }
	): Promise<void> {
		const now = options.now ?? new Date()
		const [booking] = await tx
			.select({ id: bookings.id, status: bookings.status, source: bookings.source })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.for("update")
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: `Booking "${bookingId}" was not found` })
		}
		this.refuseLegacyHistory(booking)
		// Back to paid only from refund_requested: markPaid is the only other way in.
		// PAY-7 (Sir Sean, 1 Dec): an all-no-show Booking auto-completes; a forfeiture may still end it. The caller checks every item is no_show.
		// RON-298: a paid Booking cancelled by staff keeps its money; settling its
		// refund ends it as refunded. Its places were released at cancel.
		const refundAfterCancel = to === "refunded" && booking.status === "cancelled"
		const allowed =
			to === "paid"
				? booking.status === "refund_requested"
				: (to === "forfeited" && booking.status === "completed") ||
					refundAfterCancel ||
					canTransition(booking.status, to)
		if (!allowed) {
			throw new ORPCError("CONFLICT", {
				message: `This booking is ${booking.status.replaceAll("_", " ")} and cannot become ${to.replaceAll("_", " ")}.`,
			})
		}

		const released: number[] = []
		if (to === "refunded" && !refundAfterCancel) {
			const items = await tx
				.select({ id: bookingItems.id, scheduleSlotId: bookingItems.scheduleSlotId })
				.from(bookingItems)
				.where(and(eq(bookingItems.bookingId, bookingId), eq(bookingItems.status, "booked")))
				.orderBy(asc(bookingItems.scheduleSlotId), asc(bookingItems.id))
			// Slot order, as in cancel, so two releases lock slots in the same order.
			for (const item of items) {
				await tx
					.update(scheduleSlots)
					.set({
						bookedCount: sql`greatest(${scheduleSlots.bookedCount} - 1, 0)`,
						updatedAt: now,
					})
					.where(eq(scheduleSlots.id, item.scheduleSlotId))
				released.push(item.scheduleSlotId)
			}
		}

		await tx.update(bookings).set({ status: to, updatedAt: now }).where(eq(bookings.id, bookingId))
		const actions = {
			refund_requested: "booking.refund_requested",
			paid: "booking.refund_withdrawn",
			refunded: "booking.refunded",
			forfeited: "booking.forfeited",
		} as const
		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: actions[to],
				actorId: options.actorId,
				targetType: "booking",
				targetId: String(bookingId),
				oldValue: { status: booking.status },
				newValue: {
					status: to,
					refundRequestId: options.refundRequestId,
					...(to === "refunded" ? { releasedScheduleSlotIds: released } : {}),
				},
			},
			tx
		)
	}

	/**
	 * Whether the Booking has a Payment that may still succeed: `initiated` or
	 * `pending`, heard from within the payment timeout, and not older than the
	 * deferral limit (PAY-6). While it does, the Booking is neither expired nor
	 * cancelled by the client (BKG-2). Same rule as the expiry job.
	 */
	async hasPaymentInFlight(reader: Reader, bookingId: number, now: Date): Promise<boolean> {
		const since = new Date(now.getTime() - PAYMENT_IN_FLIGHT_MINUTES * MS_PER_MINUTE)
		const startedAfter = new Date(now.getTime() - PAYMENT_DEFERRAL_MAX_HOURS * 60 * MS_PER_MINUTE)
		const [inFlight] = await reader
			.select({ id: payments.id })
			.from(payments)
			.where(
				and(
					eq(payments.bookingId, bookingId),
					inArray(payments.status, [...IN_FLIGHT_PAYMENT_STATUSES]),
					gt(payments.updatedAt, since),
					gt(payments.createdAt, startedAfter)
				)
			)
			.limit(1)
		return Boolean(inFlight)
	}

	/**
	 * MIG-3: writes one legacy Booking Item inside the import job's transaction.
	 * The Booking is matched on `legacy_id` and created with its first item, as
	 * `source = legacy` with its original Reference Number, status and date;
	 * each item adds its fee to the total. An item already there (same Service
	 * and start) is left unchanged, so a re-run writes nothing twice. A past item
	 * goes into the slot at that time, or into a disabled history slot, and takes
	 * no place. A future paid item must find an open slot with room and takes one
	 * place. No Notification is sent. A refused write throws CONFLICT, and the
	 * import marks the row invalid.
	 */
	async importLegacy(
		tx: Transaction,
		input: LegacyBookingItemInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<LegacyImportOutcome> {
		let [booking] = await tx
			.select({ id: bookings.id })
			.from(bookings)
			.where(eq(bookings.legacyId, input.bookingLegacyId))
			.for("update")
		if (booking) {
			const [existing] = await tx
				.select({ id: bookingItems.id })
				.from(bookingItems)
				.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
				.where(
					and(
						eq(bookingItems.bookingId, booking.id),
						eq(bookingItems.serviceId, input.serviceId),
						eq(scheduleSlots.startsAt, input.startsAt)
					)
				)
				.limit(1)
			if (existing) return { outcome: "skipped", targetId: String(booking.id) }
		}

		const slotId = await this.legacySlot(tx, input, now)

		if (!booking) {
			const [created] = await tx
				.insert(bookings)
				.values({
					referenceNumber: input.referenceNumber,
					clientId: input.clientId,
					status: input.status,
					kind: "regular",
					totalCentavos: 0,
					holdExpiresAt: null,
					source: "legacy",
					legacyId: input.bookingLegacyId,
					createdBy: actorId ?? input.clientId,
					createdAt: input.bookedAt,
					updatedAt: now,
				})
				.onConflictDoNothing()
				.returning({ id: bookings.id })
			if (!created) {
				throw new ORPCError("CONFLICT", {
					message: `Reference number ${input.referenceNumber} is already used by another booking`,
				})
			}
			booking = created
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_BOOKINGS,
					action: "booking.import",
					actorId,
					targetType: "booking",
					targetId: String(created.id),
					oldValue: null,
					newValue: {
						source: "legacy",
						legacyId: input.bookingLegacyId,
						referenceNumber: input.referenceNumber,
						status: input.status,
						bookedAt: input.bookedAt.toISOString(),
					},
				},
				tx
			)
		}

		const [item] = await tx
			.insert(bookingItems)
			.values({
				bookingId: booking.id,
				serviceId: input.serviceId,
				scheduleSlotId: slotId,
				locationId: input.locationId,
				feeCentavos: input.feeCentavos,
				status: input.itemStatus,
				createdAt: input.bookedAt,
				updatedAt: now,
			})
			.returning({ id: bookingItems.id })
		if (!item) {
			throw new ORPCError("INTERNAL_SERVER_ERROR", {
				message: "The booking item could not be saved",
			})
		}
		await tx
			.update(bookings)
			.set({ totalCentavos: sql`${bookings.totalCentavos} + ${input.feeCentavos}`, updatedAt: now })
			.where(eq(bookings.id, booking.id))
		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: "booking_item.import",
				actorId,
				targetType: "booking_item",
				targetId: String(item.id),
				oldValue: null,
				newValue: {
					bookingId: booking.id,
					legacyId: input.rowLegacyId,
					serviceId: input.serviceId,
					locationId: input.locationId,
					scheduleSlotId: slotId,
					feeCentavos: input.feeCentavos,
					status: input.itemStatus,
				},
			},
			tx
		)
		return { outcome: "imported", targetId: String(booking.id) }
	}

	/** MIG-3: the slot a legacy item goes into (see importLegacy). */
	private async legacySlot(
		tx: Transaction,
		input: LegacyBookingItemInput,
		now: Date
	): Promise<number> {
		const at = and(
			eq(scheduleSlots.serviceId, input.serviceId),
			eq(scheduleSlots.locationId, input.locationId),
			eq(scheduleSlots.startsAt, input.startsAt)
		)
		if (input.status === "paid") {
			const [slot] = await tx.select().from(scheduleSlots).where(at).for("update")
			if (!slot) {
				throw new ORPCError("CONFLICT", {
					message: `No schedule slot starts at ${input.startsAt.toISOString()} for this service and location. Create it on Schedules, then resume the import.`,
				})
			}
			if (slot.isDisabled || slot.startsAt.getTime() <= now.getTime()) {
				throw new ORPCError("CONFLICT", {
					message: "The schedule slot for this future paid booking is closed or has started",
				})
			}
			if (slot.bookedCount >= slot.capacity) {
				throw new ORPCError("CONFLICT", {
					message: "The schedule slot for this future paid booking is full",
				})
			}
			await tx
				.update(scheduleSlots)
				.set({ bookedCount: sql`${scheduleSlots.bookedCount} + 1`, updatedAt: now })
				.where(eq(scheduleSlots.id, slot.id))
			return slot.id
		}

		const [existing] = await tx
			.select({ id: scheduleSlots.id })
			.from(scheduleSlots)
			.where(at)
			.limit(1)
		if (existing) return existing.id
		// History takes no place: a disabled slot with no capacity, never offered for booking.
		const [created] = await tx
			.insert(scheduleSlots)
			.values({
				serviceId: input.serviceId,
				locationId: input.locationId,
				startsAt: input.startsAt,
				endsAt: input.endsAt,
				capacity: 0,
				bookedCount: 0,
				isDisabled: true,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoNothing()
			.returning({ id: scheduleSlots.id })
		if (created) return created.id
		const [raced] = await tx.select({ id: scheduleSlots.id }).from(scheduleSlots).where(at).limit(1)
		if (!raced) {
			throw new ORPCError("INTERNAL_SERVER_ERROR", {
				message: "The history slot could not be saved",
			})
		}
		return raced.id
	}

	/**
	 * MIG-3: imported history is read-only. Only a future paid legacy Booking is
	 * active. Uses the Booking row the caller already locked.
	 */
	private refuseLegacyHistory(booking: { status: string; source?: string | null }): void {
		if (booking.source === "legacy" && booking.status !== "paid") {
			throw new ORPCError("CONFLICT", {
				message: "This booking is history from the old system and cannot be changed.",
			})
		}
	}

	private async loadItemsForBookings(
		reader: Reader,
		bookingIds: number[]
	): Promise<BookingItemsById> {
		const rows = await reader
			.select({
				id: bookingItems.id,
				bookingId: bookingItems.bookingId,
				serviceId: bookingItems.serviceId,
				serviceName: services.name,
				locationId: bookingItems.locationId,
				locationName: locations.name,
				scheduleSlotId: bookingItems.scheduleSlotId,
				startsAt: scheduleSlots.startsAt,
				endsAt: scheduleSlots.endsAt,
				feeCentavos: bookingItems.feeCentavos,
				rescheduleCount: bookingItems.rescheduleCount,
				status: bookingItems.status,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, bookingItems.locationId))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(inArray(bookingItems.bookingId, bookingIds))
			.orderBy(asc(bookingItems.id))

		const map: BookingItemsById = new Map()
		for (const item of rows) {
			const list = map.get(item.bookingId) ?? []
			list.push({
				id: item.id,
				serviceId: item.serviceId,
				serviceName: item.serviceName,
				locationId: item.locationId,
				locationName: item.locationName,
				scheduleSlotId: item.scheduleSlotId,
				startsAt: item.startsAt,
				endsAt: item.endsAt,
				feeCentavos: item.feeCentavos,
				rescheduleCount: item.rescheduleCount,
				status: item.status,
			})
			map.set(item.bookingId, list)
		}
		return map
	}

	private async loadLatestPayment(
		reader: Reader,
		bookingId: number
	): Promise<BookingPaymentDetail | null> {
		// The succeeded payment when there is one, otherwise the latest attempt.
		const [row] = await reader
			.select({
				id: payments.id,
				amountCentavos: payments.amountCentavos,
				convenienceFeeCentavos: payments.convenienceFeeCentavos,
				providerCode: payments.providerCode,
				providerReference: payments.providerReference,
				channelCode: payments.channelCode,
				channelName: paymentChannels.name,
				status: payments.status,
				createdAt: payments.createdAt,
			})
			.from(payments)
			.leftJoin(paymentChannels, eq(paymentChannels.code, payments.channelCode))
			.where(eq(payments.bookingId, bookingId))
			.orderBy(
				sql`(${payments.status} = 'succeeded') desc`,
				desc(payments.createdAt),
				desc(payments.id)
			)
			.limit(1)

		if (!row) return null
		return {
			id: row.id,
			amountCentavos: row.amountCentavos,
			convenienceFeeCentavos: row.convenienceFeeCentavos,
			providerCode: row.providerCode,
			providerReference: row.providerReference,
			channelCode: row.channelCode,
			channelName:
				row.providerCode === "onsite" ? "BOQ cashier" : (row.channelName ?? row.channelCode),
			status: row.status,
			// MIG-3: a legacy payment has no e-Receipt; its own date is when it was paid.
			paidAt: row.providerCode === "legacy" ? row.createdAt : null,
			createdAt: row.createdAt,
		}
	}

	private async loadReceiptForPayment(
		reader: Reader,
		paymentId: number
	): Promise<BookingReceiptDetail | null> {
		const [row] = await reader
			.select({
				id: receipts.id,
				paymentId: receipts.paymentId,
				receiptNumber: receipts.receiptNumber,
				verificationToken: receipts.verificationToken,
				issuedAt: receipts.issuedAt,
			})
			.from(receipts)
			.where(eq(receipts.paymentId, paymentId))
			.limit(1)

		if (!row) return null
		return {
			id: row.id,
			paymentId: row.paymentId,
			receiptNumber: row.receiptNumber,
			verificationToken: row.verificationToken,
			issuedAt: row.issuedAt,
		}
	}

	private async loadDocumentsForItems(
		reader: Reader,
		items: readonly BookingItem[]
	): Promise<BookingIssuedDocument[]> {
		if (items.length === 0) return []
		const serviceByItemId = new Map(items.map(item => [item.id, item.serviceName]))
		const itemIds = items.map(item => item.id)

		const rows = await reader
			.select({
				id: documents.id,
				bookingItemId: documents.bookingItemId,
				documentType: documents.documentType,
				documentNumber: documents.documentNumber,
				status: documents.status,
				issuedAt: documents.issuedAt,
				validUntil: documents.validUntil,
			})
			.from(documents)
			.where(inArray(documents.bookingItemId, itemIds))
			.orderBy(desc(documents.issuedAt), desc(documents.id))

		return rows.flatMap(row => {
			if (row.bookingItemId === null) return []
			return [
				{
					id: row.id,
					bookingItemId: row.bookingItemId,
					serviceName: serviceByItemId.get(row.bookingItemId) ?? "Service",
					documentType: row.documentType as BookingIssuedDocument["documentType"],
					documentNumber: row.documentNumber,
					status: row.status,
					issuedAt: row.issuedAt,
					validUntil: row.validUntil,
				},
			]
		})
	}

	/**
	 * RON-291 (R113): whether clients may reschedule their own bookings, so the
	 * client hides Reschedule when it is off. Left out when the policy cannot be read.
	 */
	private async clientRescheduleEnabled(): Promise<boolean | undefined> {
		try {
			return await this.policyService.get("booking.client_reschedule_enabled")
		} catch {
			return undefined
		}
	}

	/** One Booking with its items, as the API returns it. */
	/** BKG-5: the reschedule limit shown to the client; left out when the policy cannot be read. */
	private async rescheduleLimit(): Promise<number | undefined> {
		try {
			return await this.policyService.get("booking.max_reschedules")
		} catch {
			return undefined
		}
	}

	private async loadBooking(reader: Reader, bookingId: number): Promise<Booking> {
		const [booking] = await reader
			.select()
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.limit(1)
		if (!booking) {
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}

		const items = await reader
			.select({
				id: bookingItems.id,
				serviceId: bookingItems.serviceId,
				serviceName: services.name,
				locationId: bookingItems.locationId,
				locationName: locations.name,
				scheduleSlotId: bookingItems.scheduleSlotId,
				startsAt: scheduleSlots.startsAt,
				endsAt: scheduleSlots.endsAt,
				feeCentavos: bookingItems.feeCentavos,
				rescheduleCount: bookingItems.rescheduleCount,
				status: bookingItems.status,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, bookingItems.locationId))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(eq(bookingItems.bookingId, bookingId))
			.orderBy(asc(bookingItems.id))

		return {
			id: booking.id,
			referenceNumber: booking.referenceNumber,
			status: booking.status,
			kind: booking.kind,
			source: booking.source,
			totalCentavos: booking.totalCentavos,
			holdExpiresAt: booking.holdExpiresAt,
			payOnsite: booking.payOnsite,
			cancelReason: booking.cancelReason,
			cancelledAt: booking.cancelledAt,
			createdAt: booking.createdAt,
			rescheduleLimit: await this.rescheduleLimit(),
			clientRescheduleEnabled: await this.clientRescheduleEnabled(),
			items,
		}
	}

	/**
	 * Audit a refused attempt on someone else's (or a missing) Booking. Written
	 * outside any transaction: nothing changed, and the request is about to fail.
	 */
	private async recordDenial(
		actorId: string,
		action: string,
		bookingId: number,
		reason: "not_owner" | "not_found"
	): Promise<void> {
		await this.auditService.record({
			domain: AUDIT_DOMAIN_BOOKINGS,
			action,
			outcome: "denied",
			actorId,
			targetType: "booking",
			targetId: String(bookingId),
			reason,
		})
	}

	/** Draw Reference Numbers until one is not already in use. */
	private async unusedReferenceNumber(tx: Transaction, now: Date): Promise<string> {
		for (let attempt = 0; attempt < MAX_REFERENCE_ATTEMPTS; attempt++) {
			const referenceNumber = generateReferenceNumber(now)
			const [taken] = await tx
				.select({ id: bookings.id })
				.from(bookings)
				.where(eq(bookings.referenceNumber, referenceNumber))
				.limit(1)
			if (!taken) return referenceNumber
		}
		throw new ORPCError("INTERNAL_SERVER_ERROR", {
			message: "A reference number could not be generated. Please try again.",
		})
	}
}
