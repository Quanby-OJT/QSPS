import { and, eq, max, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core"

import {
	auditLog,
	bookingItems,
	documents,
	payments,
	receipts,
	refundRequests,
	services,
	users,
} from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { scopeCondition, type ResolvedScope } from "@/common/scope/scope-match"
import { displayEmail } from "@/common/users/placeholder-email"

/**
 * RON-301 (TOR R033): the transaction monitor list shows, per Booking, its last
 * action: the newest entry of the Booking's audit timeline, who did it and when.
 *
 * "The Booking's audit timeline" is the same set of events the detail view
 * (`ReportsService.transactionDetail`) lists: audit rows whose target is the
 * Booking, one of its in-scope Booking items, one of its Payments or their
 * Receipts, a Document of an in-scope Booking item, or one of its Refund
 * requests. Newest is the highest audit id, the timeline's own order.
 */

const ACTION_LABELS: Record<string, string> = {
	// Booking
	"booking.create": "Booked",
	"booking.walk_in.create": "Walk-in booked",
	"booking.vip.create": "VIP booking created",
	"booking.import": "Imported from old system",
	"booking.read": "Viewed",
	"booking.pay_onsite": "Chose to pay onsite",
	"booking.paid": "Paid",
	"booking.completed": "Completed",
	"booking.cancel": "Cancelled",
	"booking.cancelled": "Cancelled",
	"booking.cancel_and_refund": "Cancelled, refund requested",
	"booking.refunded": "Refunded",
	"booking.reopened": "Reopened",
	"booking.override.cancel": "Cancelled (override)",
	"booking.override.reinstate": "Reinstated (override)",
	"booking.expedite.request": "Expedite requested",
	"booking.expedite.approve": "Expedite approved",
	"booking.expedite.reject": "Expedite rejected",
	"booking.expedite.document_read": "Expedite document viewed",
	// Booking item
	"booking_item.check_in": "Checked in",
	"booking_item.reschedule": "Rescheduled",
	"booking_item.staff_reschedule": "Rescheduled by staff",
	"booking_item.override": "Status overridden",
	"booking_item.import": "Imported from old system",
	// `booking_item.<status>` from BookingService.transitionItem (PRC-1).
	"booking_item.checked_in": "Checked in",
	"booking_item.in_assessment": "Assessment started",
	"booking_item.returned": "Returned for correction",
	"booking_item.cleared": "Cleared",
	"booking_item.pending_head_approval": "Sent for head approval",
	"booking_item.issued": "Issued",
	"booking_item.rejected": "Rejected",
	"booking_item.no_show": "No-show",
	"booking_item.read": "Viewed",
	"assessment.create": "Assessed",
	"assessment.approve": "Assessment approved",
	"assessment.override": "Assessment overridden",
	"assessment.send_back": "Assessment sent back",
	"step_result.record": "Step result recorded",
	"step_result.correct": "Step result corrected",
	"step_result.print": "Step result printed",
	"pe_results.release": "PE results released",
	"pe_results.download": "PE results downloaded",
	"printout.application": "Application form printed",
	"printout.request_for_payment": "Request for payment printed",
	// Payment and Receipt
	"payment.create": "Payment started",
	"payment.checkout": "Payment started",
	"payment.collect_onsite": "Payment collected",
	"payment.succeeded": "Paid",
	"payment.failed": "Payment failed",
	"payment.expired": "Payment expired",
	"payment.mark_paid_override": "Marked paid (override)",
	"payment.review.resolve": "Payment review resolved",
	"payment.refunded": "Refunded",
	"payment.import": "Imported from old system",
	"payment.read": "Payment viewed",
	"receipt.issue": "Receipt issued",
	"receipt.read": "Receipt viewed",
	// Document
	"document.issue": "Certificate issued",
	"document.reissue": "Certificate reissued",
	"document.revoke": "Certificate revoked",
	"document.print": "Certificate printed",
	"document.read": "Certificate viewed",
	"document.import": "Imported from old system",
	// Refund request
	"refund.request": "Refund requested",
	"refund.approve": "Refund approved",
	"refund.reject": "Refund rejected",
	"refund.settle": "Refund settled",
	// Refusals
	"scope.check": "Access check",
	"permission.check": "Access check",
}

/** "booking_item.staff_reschedule" -> "Booking item staff reschedule". */
function humanise(action: string): string {
	const text = action.replace(/[._]+/g, " ").trim()
	return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Unknown action"
}

/**
 * A readable label for an audit action, e.g. "document.issue" -> "Certificate
 * issued". A refusal says so: "Receipt viewed (denied)".
 */
export function auditActionLabel(action: string, outcome = "success"): string {
	const label = ACTION_LABELS[action] ?? humanise(action)
	return outcome && outcome !== "success" ? `${label} (${outcome})` : label
}

/** Who an audit row names: the user's name, else email or id; "System" when there is no actor. */
export function auditActorLabel(row: {
	actorId: string | null
	actorName: string | null
	actorEmail: string | null
}): string {
	if (row.actorId === null) return "System"
	return (
		row.actorName?.trim() || (row.actorEmail ? displayEmail(row.actorEmail) : null) || row.actorId
	)
}

/**
 * The newest audit event of the Booking `bookingId` points at, as a LATERAL
 * subquery: join it with `leftJoinLateral(lastActionLateral(...), sql\`true\`)`.
 * Every branch reads `audit_log_target_idx` (target_type, target_id, id).
 */
export function lastActionLateral(bookingId: SQLWrapper, scope: ResolvedScope) {
	const bookingEvent = alias(auditLog, "la_booking_event")
	const itemEvent = alias(auditLog, "la_item_event")
	const paymentEvent = alias(auditLog, "la_payment_event")
	const receiptEvent = alias(auditLog, "la_receipt_event")
	const documentEvent = alias(auditLog, "la_document_event")
	const refundEvent = alias(auditLog, "la_refund_event")
	const item = alias(bookingItems, "la_item")
	const itemService = alias(services, "la_item_service")
	const documentItem = alias(bookingItems, "la_document_item")
	const documentService = alias(services, "la_document_service")
	const document = alias(documents, "la_document")
	const payment = alias(payments, "la_payment")
	const receiptPayment = alias(payments, "la_receipt_payment")
	const receipt = alias(receipts, "la_receipt")
	const refund = alias(refundRequests, "la_refund")
	const actor = alias(users, "la_actor")

	const asText = (column: SQLWrapper) => sql`${column}::text`
	// The detail view lists Booking item and Document events of in-scope items only.
	const inScopeItem = (
		row: { locationId: AnyPgColumn },
		service: { serviceCategoryId: AnyPgColumn }
	): SQL | undefined =>
		scopeCondition(scope, {
			serviceCategoryId: service.serviceCategoryId,
			locationId: row.locationId,
		})

	const newest: SQL[] = [
		sql`(${db
			.select({ id: max(bookingEvent.id) })
			.from(bookingEvent)
			.where(
				and(eq(bookingEvent.targetType, "booking"), eq(bookingEvent.targetId, asText(bookingId)))
			)})`,
		sql`(${db
			.select({ id: max(itemEvent.id) })
			.from(item)
			.innerJoin(itemService, eq(itemService.id, item.serviceId))
			.innerJoin(
				itemEvent,
				and(eq(itemEvent.targetType, "booking_item"), eq(itemEvent.targetId, asText(item.id)))
			)
			.where(and(eq(item.bookingId, bookingId), inScopeItem(item, itemService)))})`,
		sql`(${db
			.select({ id: max(paymentEvent.id) })
			.from(payment)
			.innerJoin(
				paymentEvent,
				and(eq(paymentEvent.targetType, "payment"), eq(paymentEvent.targetId, asText(payment.id)))
			)
			.where(eq(payment.bookingId, bookingId))})`,
		sql`(${db
			.select({ id: max(receiptEvent.id) })
			.from(receipt)
			.innerJoin(receiptPayment, eq(receiptPayment.id, receipt.paymentId))
			.innerJoin(
				receiptEvent,
				and(eq(receiptEvent.targetType, "receipt"), eq(receiptEvent.targetId, asText(receipt.id)))
			)
			.where(eq(receiptPayment.bookingId, bookingId))})`,
		sql`(${db
			.select({ id: max(documentEvent.id) })
			.from(document)
			.innerJoin(documentItem, eq(documentItem.id, document.bookingItemId))
			.innerJoin(documentService, eq(documentService.id, documentItem.serviceId))
			.innerJoin(
				documentEvent,
				and(
					eq(documentEvent.targetType, "document"),
					eq(documentEvent.targetId, asText(document.id))
				)
			)
			.where(
				and(eq(documentItem.bookingId, bookingId), inScopeItem(documentItem, documentService))
			)})`,
		sql`(${db
			.select({ id: max(refundEvent.id) })
			.from(refund)
			.innerJoin(
				refundEvent,
				and(
					eq(refundEvent.targetType, "refund_request"),
					eq(refundEvent.targetId, asText(refund.id))
				)
			)
			.where(eq(refund.bookingId, bookingId))})`,
	]

	// GREATEST skips nulls: a Booking with no events of one kind still finds the rest.
	return db
		.select({
			action: auditLog.action,
			outcome: auditLog.outcome,
			actorId: auditLog.actorId,
			actorRole: auditLog.actorRole,
			at: sql<Date>`${auditLog.createdAt}`.mapWith(auditLog.createdAt).as("last_action_at"),
			actorName: sql<string | null>`${actor.name}`.as("last_actor_name"),
			actorEmail: sql<string | null>`${actor.email}`.as("last_actor_email"),
		})
		.from(auditLog)
		.leftJoin(actor, eq(actor.id, auditLog.actorId))
		.where(eq(auditLog.id, sql`greatest(${sql.join(newest, sql`, `)})`))
		.as("last_action")
}

/** One row of {@link lastActionLateral}; null when the Booking has no audit event. */
export type LastActionSource = {
	action: string
	outcome: string
	actorId: string | null
	actorRole: string | null
	at: Date
	actorName: string | null
	actorEmail: string | null
} | null

export type LastAction = {
	/** Readable label, e.g. "Certificate issued". */
	lastAction: string
	/** The audit action, e.g. "document.issue"; null when the Booking has no audit event. */
	lastActionCode: string | null
	/** Actor name, or "System". */
	lastActor: string
	/** Actor role names at that moment, e.g. "Cashier"; null for System. */
	lastActorRole: string | null
	lastActionAt: Date
}

/**
 * The last action of a Booking. With no audit event at all (some seeded or
 * very old rows) the Booking's creation is the newest known action, so the
 * list never shows a blank cell.
 */
export function lastActionOf(
	source: LastActionSource,
	booking: { createdAt: Date; createdByName: string | null }
): LastAction {
	if (source === null) {
		return {
			lastAction: auditActionLabel("booking.create"),
			lastActionCode: null,
			lastActor: booking.createdByName?.trim() || "System",
			lastActorRole: null,
			lastActionAt: booking.createdAt,
		}
	}
	return {
		lastAction: auditActionLabel(source.action, source.outcome),
		lastActionCode: source.action,
		lastActor: auditActorLabel(source),
		lastActorRole: source.actorId === null ? null : source.actorRole?.trim() || null,
		lastActionAt: source.at,
	}
}
