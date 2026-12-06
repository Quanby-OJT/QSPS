import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm"

import type {
	Booking,
	CreateVipBookingInput,
	VipLocationOption,
	VipOptions,
	VipSlots,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	locations,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { PolicyService } from "@/common/policy/policy.service"
import { inScope, NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"

import { BookingService } from "../bookings/bookings.service"
import { manilaDateTimeToUtc } from "../schedules/manila-time"
import { serviceResponse } from "../services/service-response"

const AUDIT_DOMAIN_BOOKINGS = "bookings"
const MS_PER_DAY = 86_400_000
/** Same as VIP_COUNTED_STATUSES in BookingService: VIP Bookings still in force. */
const COUNTED_STATUSES = ["pending_payment", "paid", "completed", "refund_requested"] as const

function requireActor(actorId: string | null): string {
	if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in first" })
	return actorId
}

function slotNotFound() {
	return new ORPCError("NOT_FOUND", { message: "Schedule slot not found" })
}

/**
 * The Service Categories a Scope allows at one Location: null for every
 * category, an empty list when no Scope row reaches the Location.
 */
function categoriesAt(scope: ResolvedScope, locationId: number): number[] | null {
	if (scope.nationwide) return null
	const rows = scope.entries.filter(
		entry => entry.locationId === null || entry.locationId === locationId
	)
	if (rows.some(entry => entry.serviceCategoryId === null)) return null
	return [...new Set(rows.map(entry => entry.serviceCategoryId as number))].sort((a, b) => a - b)
}

/**
 * BKG-7: VIP Bookings. Staff with `bookings.vip:create` book an existing
 * client into one slot regardless of its capacity. This service checks Scope
 * (ADM-2: 404 and a denied audit outside it); the Booking itself, the daily
 * limit, the justification and the audit entry are `BookingService.create`'s.
 */
@Injectable()
export class VipService {
	constructor(
		private readonly bookingService: BookingService,
		private readonly auditService: AuditService,
		private readonly policyService: PolicyService
	) {}

	/**
	 * RON-302: the active Locations and Services the caller may book VIP into
	 * (ADM-2). A Location is listed when a Scope row reaches it, with the
	 * categories allowed there; a Service when a Scope row covers its category.
	 */
	async options(
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<VipOptions> {
		requireActor(actorId)
		const locationRows = await db
			.select()
			.from(locations)
			.where(eq(locations.isActive, true))
			.orderBy(asc(locations.name))
		const serviceRows = await db
			.select({ service: services, category: serviceCategories })
			.from(services)
			.innerJoin(serviceCategories, eq(services.serviceCategoryId, serviceCategories.id))
			.where(eq(services.isActive, true))
			.orderBy(asc(serviceCategories.name), asc(services.name))

		const locationOptions: VipLocationOption[] = []
		for (const location of locationRows) {
			if (!inScope(scope, { locationId: location.id })) continue
			locationOptions.push({ ...location, serviceCategoryIds: categoriesAt(scope, location.id) })
		}
		return {
			locations: locationOptions,
			services: serviceRows
				.filter(({ service }) => inScope(scope, { serviceCategoryId: service.serviceCategoryId }))
				.map(({ service, category }) => serviceResponse(service, category)),
		}
	}

	/**
	 * A Service's slots at a Location on one date, full ones included.
	 * `outsideScope` tells a choice outside the caller's Scope (no slots shown)
	 * from a day that simply has none.
	 */
	async slots(
		serviceId: number,
		locationId: number,
		date: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<VipSlots> {
		requireActor(actorId)
		const dailyLimit = await this.policyService.get("booking.vip_daily_limit")
		const [service] = await db
			.select({ serviceCategoryId: services.serviceCategoryId })
			.from(services)
			.where(eq(services.id, serviceId))
			.limit(1)
		if (!service || !inScope(scope, { serviceCategoryId: service.serviceCategoryId, locationId })) {
			return { date, dailyLimit, used: 0, slots: [], outsideScope: true }
		}

		const dayStart = manilaDateTimeToUtc(date, "00:00")
		const dayEnd = new Date(dayStart.getTime() + MS_PER_DAY)
		const rows = await db
			.select()
			.from(scheduleSlots)
			.where(
				and(
					eq(scheduleSlots.serviceId, serviceId),
					eq(scheduleSlots.locationId, locationId),
					gte(scheduleSlots.startsAt, dayStart),
					lt(scheduleSlots.startsAt, dayEnd)
				)
			)
			.orderBy(asc(scheduleSlots.startsAt), asc(scheduleSlots.id))
		const [counted] = await db
			.select({ count: sql<number>`count(distinct ${bookings.id})::int` })
			.from(bookings)
			.innerJoin(bookingItems, eq(bookingItems.bookingId, bookings.id))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(
				and(
					eq(bookings.kind, "vip"),
					inArray(bookings.status, [...COUNTED_STATUSES]),
					eq(bookingItems.locationId, locationId),
					gte(scheduleSlots.startsAt, dayStart),
					lt(scheduleSlots.startsAt, dayEnd)
				)
			)
		return {
			date,
			dailyLimit,
			used: counted?.count ?? 0,
			outsideScope: false,
			slots: rows.map(slot => ({
				id: slot.id,
				startsAt: slot.startsAt,
				endsAt: slot.endsAt,
				capacity: slot.capacity,
				bookedCount: slot.bookedCount,
				remaining: slot.capacity - slot.bookedCount,
				assignable: !slot.isDisabled && slot.startsAt.getTime() > now.getTime(),
			})),
		}
	}

	/**
	 * Book the client. A slot outside the caller's Scope answers 404 and the
	 * attempt is audited as denied. Capacity is not checked; the daily limit,
	 * the one unpaid booking, the questionnaire and the policies are.
	 */
	async createBooking(
		input: CreateVipBookingInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<Booking> {
		const staffId = requireActor(actorId)

		const [slot] = await db
			.select({
				id: scheduleSlots.id,
				locationId: scheduleSlots.locationId,
				serviceCategoryId: services.serviceCategoryId,
			})
			.from(scheduleSlots)
			.innerJoin(services, eq(services.id, scheduleSlots.serviceId))
			.where(eq(scheduleSlots.id, input.scheduleSlotId))
			.limit(1)
		if (!slot) throw slotNotFound()
		if (
			!inScope(scope, { serviceCategoryId: slot.serviceCategoryId, locationId: slot.locationId })
		) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_BOOKINGS,
				action: "booking.vip.create",
				outcome: "denied",
				actorId: staffId,
				targetType: "schedule_slot",
				targetId: String(slot.id),
				reason: "outside_scope",
			})
			throw slotNotFound()
		}

		const [client] = await db
			.select({ id: users.id })
			.from(users)
			.where(
				and(
					eq(users.id, input.clientId),
					eq(users.accountType, "client"),
					isNull(users.deletedAt),
					isNull(users.disabledAt)
				)
			)
			.limit(1)
		if (!client) throw new ORPCError("NOT_FOUND", { message: "Client not found" })

		return this.bookingService.create(
			{
				items: [
					{ scheduleSlotId: input.scheduleSlotId, ...(input.form ? { form: input.form } : {}) },
				],
				acceptedPolicyDocumentIds: input.acceptedPolicyDocumentIds,
			},
			staffId,
			now,
			{ kind: "vip", clientId: client.id, justification: input.justification }
		)
	}
}
