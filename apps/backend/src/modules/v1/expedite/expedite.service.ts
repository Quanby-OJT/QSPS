import { Inject, Injectable, Logger, Optional } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, lte, ne, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type {
	BookingStatus,
	ExpediteDates,
	ExpediteDatesRequest,
	ExpediteQueueRequest,
	ExpediteRequest,
	ExpediteSettings,
	ExpediteSlot,
	RequestExpediteInput,
	StaffExpediteRequest,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	expediteRequests,
	locations,
	scheduleSlots,
	services,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { PolicyService } from "@/common/policy/policy.service"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import {
	inScope,
	NATIONWIDE_SCOPE,
	scopeCondition,
	type ResolvedScope,
} from "@/common/scope/scope-match"
import { sniffContentType } from "@/common/storage/content-type"
import { FILE_STORAGE, type FileStorage } from "@/common/storage/file-storage"
import { displayEmail } from "@/common/users/placeholder-email"

import { BookingService } from "../bookings/bookings.service"
import { manilaDateTimeToUtc } from "../schedules/manila-time"

const AUDIT_DOMAIN_BOOKINGS = "bookings"
const MS_PER_DAY = 86_400_000
/** How many decided (or all) requests the queue shows. */
const MAX_LISTED = 200

/** Extensions for the travel document download, by its real type. */
const DOCUMENT_EXTENSIONS: Record<string, string> = {
	"application/pdf": "pdf",
	"image/jpeg": "jpg",
	"image/png": "png",
}

const logger = new Logger("ExpediteService")

const decider = alias(users, "expedite_decider")

function requireActor(actorId: string | null): string {
	if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in first" })
	return actorId
}

function notFound() {
	return new ORPCError("NOT_FOUND", { message: "Expedite request not found" })
}

/** The columns every view of a request reads. */
const requestColumns = {
	bookingId: bookings.id,
	referenceNumber: bookings.referenceNumber,
	status: bookings.status,
	clientId: bookings.clientId,
	totalCentavos: bookings.totalCentavos,
	holdExpiresAt: bookings.holdExpiresAt,
	createdAt: bookings.createdAt,
	serviceId: expediteRequests.serviceId,
	serviceName: services.name,
	serviceCategoryId: services.serviceCategoryId,
	locationId: expediteRequests.locationId,
	locationName: locations.name,
	requestedDate: expediteRequests.requestedDate,
	reason: expediteRequests.reason,
	travelDocumentKey: expediteRequests.travelDocumentKey,
	travelDocumentName: expediteRequests.travelDocumentName,
	decidedAt: expediteRequests.decidedAt,
	rejectionReason: expediteRequests.rejectionReason,
	clientName: users.name,
	clientEmail: users.email,
	clientMobile: users.mobile,
	decidedByName: decider.name,
}

/** One request with its Booking, Service, Location, client and decider. */
interface RequestRow {
	bookingId: number
	referenceNumber: string
	status: BookingStatus
	clientId: string
	totalCentavos: number
	holdExpiresAt: Date | null
	createdAt: Date
	serviceId: number
	serviceName: string
	serviceCategoryId: number
	locationId: number
	locationName: string
	requestedDate: string
	reason: string
	travelDocumentKey: string | null
	travelDocumentName: string | null
	decidedAt: Date | null
	rejectionReason: string | null
	clientName: string
	clientEmail: string
	clientMobile: string | null
	decidedByName: string | null
}

/**
 * BKG-6: reading and deciding Expedite Bookings. Every status change goes
 * through BookingService (DOMAIN-MODEL.md section 6); this service checks
 * Scope (ADM-2: 404 and a denied audit outside it) and builds the views.
 */
@Injectable()
export class ExpediteService {
	constructor(
		private readonly bookingService: BookingService,
		private readonly auditService: AuditService,
		private readonly policyService: PolicyService,
		@Optional() @Inject(FILE_STORAGE) private readonly storage?: FileStorage
	) {}

	/** The Expedite Policy as the client form needs it (R111, RON-297). */
	async settings(): Promise<ExpediteSettings> {
		const [enabled, shortNoticeHours, maxDaysAhead] = await Promise.all([
			this.policyService.get("booking.expedite_enabled"),
			this.policyService.get("booking.expedite_short_notice_hours"),
			this.policyService.get("booking.expedite_max_days_ahead"),
		])
		return { enabled, shortNoticeHours, maxDaysAhead }
	}

	/** RON-297: which dates of a month can be requested, by the one expedite date rule. */
	async dates(input: ExpediteDatesRequest, now: Date = new Date()): Promise<ExpediteDates> {
		return this.bookingService.expediteDates(input, now)
	}

	/** The caller's own requests, newest first. */
	async mine(actorId: string | null): Promise<ExpediteRequest[]> {
		const clientId = requireActor(actorId)
		const rows = await this.select(eq(bookings.clientId, clientId), [
			desc(bookings.createdAt),
			desc(bookings.id),
		])
		const slots = await this.assignedSlots(rows.map(row => row.bookingId))
		return rows.map(row => toClientView(row, slots.get(row.bookingId) ?? null))
	}

	async request(
		input: RequestExpediteInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<ExpediteRequest> {
		const { bookingId } = await this.bookingService.requestExpedite(input, actorId, now)
		const [row] = await this.select(eq(bookings.id, bookingId))
		if (!row) throw notFound()
		return toClientView(row, null)
	}

	/**
	 * Requests inside the Scope: waiting ones oldest first, or the others
	 * (decided, approved, rejected, all) newest first. RON-297: optionally one
	 * Service, one Location and a range of requested dates.
	 */
	async queue(
		filter: ExpediteQueueRequest | ExpediteQueueRequest["status"],
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<StaffExpediteRequest[]> {
		const input: ExpediteQueueRequest = typeof filter === "string" ? { status: filter } : filter
		const inside = scopeCondition(scope, {
			serviceCategoryId: services.serviceCategoryId,
			locationId: expediteRequests.locationId,
		})
		const narrowed = and(
			inside,
			input.serviceId === undefined ? undefined : eq(expediteRequests.serviceId, input.serviceId),
			input.locationId === undefined
				? undefined
				: eq(expediteRequests.locationId, input.locationId),
			input.dateFrom === undefined
				? undefined
				: gte(expediteRequests.requestedDate, input.dateFrom),
			input.dateTo === undefined ? undefined : lte(expediteRequests.requestedDate, input.dateTo)
		)
		const decided = isNotNull(expediteRequests.decidedAt)
		const byStatus: Record<ExpediteQueueRequest["status"], SQL | undefined> = {
			pending: eq(bookings.status, "pending_approval"),
			decided,
			approved: and(decided, ne(bookings.status, "rejected")),
			rejected: and(decided, eq(bookings.status, "rejected")),
			all: undefined,
		}
		const where = and(byStatus[input.status], narrowed)
		const rows =
			input.status === "pending"
				? await this.select(where, [asc(bookings.createdAt), asc(bookings.id)])
				: input.status === "all"
					? await this.select(where, [desc(bookings.createdAt), desc(bookings.id)], MAX_LISTED)
					: await this.select(
							where,
							[desc(expediteRequests.decidedAt), desc(bookings.id)],
							MAX_LISTED
						)
		const slots = await this.assignedSlots(rows.map(row => row.bookingId))
		return rows.map(row => toStaffView(row, slots.get(row.bookingId) ?? null))
	}

	/** The request's Service and Location slots on one Manila date. */
	async slots(
		bookingId: number,
		date: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<ExpediteSlot[]> {
		const staffId = requireActor(actorId)
		const row = await this.requireInScope(bookingId, staffId, scope)
		const dayStart = manilaDateTimeToUtc(date, "00:00")
		const dayEnd = new Date(dayStart.getTime() + MS_PER_DAY)
		const slots = await db
			.select()
			.from(scheduleSlots)
			.where(
				and(
					eq(scheduleSlots.serviceId, row.serviceId),
					eq(scheduleSlots.locationId, row.locationId),
					gte(scheduleSlots.startsAt, dayStart),
					lt(scheduleSlots.startsAt, dayEnd)
				)
			)
			.orderBy(asc(scheduleSlots.startsAt), asc(scheduleSlots.id))
		return slots.map(slot => ({
			id: slot.id,
			startsAt: slot.startsAt,
			endsAt: slot.endsAt,
			capacity: slot.capacity,
			bookedCount: slot.bookedCount,
			remaining: slot.capacity - slot.bookedCount,
			assignable: !slot.isDisabled && slot.startsAt.getTime() > now.getTime(),
		}))
	}

	async approve(
		bookingId: number,
		scheduleSlotId: number,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<StaffExpediteRequest> {
		const staffId = requireActor(actorId)
		await this.requireInScope(bookingId, staffId, scope)
		await this.bookingService.approveExpedite(bookingId, scheduleSlotId, staffId, now)
		return this.staffView(bookingId)
	}

	async reject(
		bookingId: number,
		reason: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<StaffExpediteRequest> {
		const staffId = requireActor(actorId)
		await this.requireInScope(bookingId, staffId, scope)
		await this.bookingService.rejectExpedite(bookingId, reason, staffId, now)
		return this.staffView(bookingId)
	}

	/**
	 * The travel document's bytes, for staff deciding the request. The type is
	 * read from the bytes again; every read is audited.
	 */
	async document(
		bookingId: number,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<{ fileName: string; contentType: string; body: Uint8Array }> {
		const staffId = requireActor(actorId)
		const row = await this.requireInScope(bookingId, staffId, scope)
		const missing = new ORPCError("NOT_FOUND", { message: "This request has no travel document" })
		if (!row.travelDocumentKey) throw missing

		const body = this.storage ? await this.storage.read(row.travelDocumentKey) : null
		const contentType = body ? sniffContentType(body) : null
		if (!body || !contentType) {
			logger.warn({ event: "expedite.document.missing", bookingId })
			throw missing
		}
		await this.auditService.record({
			domain: AUDIT_DOMAIN_BOOKINGS,
			action: "booking.expedite.document_read",
			actorId: staffId,
			targetType: "booking",
			targetId: String(bookingId),
			oldValue: null,
			newValue: { fileKey: row.travelDocumentKey },
		})
		return {
			fileName: `${row.referenceNumber}-travel-document.${DOCUMENT_EXTENSIONS[contentType] ?? "bin"}`,
			contentType,
			body,
		}
	}

	private async staffView(bookingId: number): Promise<StaffExpediteRequest> {
		const [row] = await this.select(eq(bookings.id, bookingId))
		if (!row) throw notFound()
		const slots = await this.assignedSlots([bookingId])
		return toStaffView(row, slots.get(bookingId) ?? null)
	}

	/** The request, or 404; outside the caller's Scope also 404, with a denied audit. */
	private async requireInScope(
		bookingId: number,
		staffId: string,
		scope: ResolvedScope
	): Promise<RequestRow> {
		const [row] = await this.select(eq(bookings.id, bookingId))
		if (!row) throw notFound()
		if (!inScope(scope, { serviceCategoryId: row.serviceCategoryId, locationId: row.locationId })) {
			await denyOutsideScope(this.auditService, staffId, {
				type: "booking",
				id: bookingId,
				notFoundMessage: "Expedite request not found",
			})
		}
		return row
	}

	private async select(
		where: SQL | undefined,
		orderBy: SQL[] = [],
		limit?: number
	): Promise<RequestRow[]> {
		const query = db
			.select(requestColumns)
			.from(expediteRequests)
			.innerJoin(bookings, eq(bookings.id, expediteRequests.bookingId))
			.innerJoin(services, eq(services.id, expediteRequests.serviceId))
			.innerJoin(locations, eq(locations.id, expediteRequests.locationId))
			.innerJoin(users, eq(users.id, bookings.clientId))
			.leftJoin(decider, eq(decider.id, expediteRequests.decidedBy))
			.where(where)
			.orderBy(...orderBy)
		const rows = await (limit === undefined ? query : query.limit(limit))
		return rows as RequestRow[]
	}

	/** The slot of each approved request (its one Booking Item). */
	private async assignedSlots(
		bookingIds: number[]
	): Promise<Map<number, ExpediteRequest["assignedSlot"]>> {
		if (bookingIds.length === 0) return new Map()
		const rows = await db
			.select({
				bookingId: bookingItems.bookingId,
				scheduleSlotId: scheduleSlots.id,
				startsAt: scheduleSlots.startsAt,
				endsAt: scheduleSlots.endsAt,
			})
			.from(bookingItems)
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(inArray(bookingItems.bookingId, bookingIds))
			.orderBy(asc(bookingItems.id))
		const map = new Map<number, ExpediteRequest["assignedSlot"]>()
		for (const row of rows) {
			if (!map.has(row.bookingId)) {
				map.set(row.bookingId, {
					scheduleSlotId: row.scheduleSlotId,
					startsAt: row.startsAt,
					endsAt: row.endsAt,
				})
			}
		}
		return map
	}
}

function toClientView(
	row: RequestRow,
	assignedSlot: ExpediteRequest["assignedSlot"]
): ExpediteRequest {
	return {
		bookingId: row.bookingId,
		referenceNumber: row.referenceNumber,
		status: row.status,
		serviceId: row.serviceId,
		serviceName: row.serviceName,
		locationId: row.locationId,
		locationName: row.locationName,
		requestedDate: row.requestedDate,
		reason: row.reason,
		travelDocumentName: row.travelDocumentName,
		feeCentavos: row.totalCentavos,
		createdAt: row.createdAt,
		decidedAt: row.decidedAt,
		rejectionReason: row.rejectionReason,
		assignedSlot,
		holdExpiresAt: row.status === "pending_payment" ? row.holdExpiresAt : null,
	}
}

function toStaffView(
	row: RequestRow,
	assignedSlot: ExpediteRequest["assignedSlot"]
): StaffExpediteRequest {
	return {
		...toClientView(row, assignedSlot),
		clientName: row.clientName,
		clientEmail: displayEmail(row.clientEmail),
		clientMobile: row.clientMobile,
		hasTravelDocument: row.travelDocumentKey !== null,
		decidedByName: row.decidedByName,
	}
}
