import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, eq, gte, lt } from "drizzle-orm"

import type { StaffBooking, StaffRescheduleInput, StaffSlot } from "@repo/contracts"
import { bookingItems, bookings, locations, scheduleSlots, services, users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import { inScope, NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"
import { displayEmail } from "@/common/users/placeholder-email"

import { BookingService } from "../bookings/bookings.service"
import { PaymentService } from "../payments/payments.service"
import { manilaDateTimeToUtc } from "../schedules/manila-time"

const MS_PER_DAY = 86_400_000
const BOOKING_NOT_FOUND = "Booking not found"

function requireActor(actorId: string | null): string {
	if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in first" })
	return actorId
}

/** The detail plus each item's Service Category, for the Scope check only. */
type ScopedBooking = Omit<StaffBooking, "items"> & {
	items: (StaffBooking["items"][number] & { serviceCategoryId: number })[]
}

function bookingNotFound() {
	return new ORPCError("NOT_FOUND", { message: BOOKING_NOT_FOUND })
}

/**
 * BKG-8: staff reschedule and override. Permissions are RbacGuard's (403 and
 * a denied audit without the key). This service checks Scope: a Booking is
 * inside it only when every one of its items is, otherwise 404 and a denied
 * `scope.check` audit (ADM-2). The changes themselves, the slot counts, the
 * audit entries and the notifications are BookingService's (and, for the
 * RON-292 "mark paid" override, PaymentService's).
 */
@Injectable()
export class StaffBookingsService {
	constructor(
		private readonly bookingService: BookingService,
		private readonly auditService: AuditService,
		private readonly paymentService: PaymentService
	) {}

	/** Find a Booking by Reference Number. */
	async lookup(
		referenceNumber: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<StaffBooking> {
		requireActor(actorId)
		const [row] = await db
			.select({ id: bookings.id })
			.from(bookings)
			.where(eq(bookings.referenceNumber, referenceNumber))
			.limit(1)
		if (!row) throw bookingNotFound()
		return this.detailInScope(row.id, actorId, scope)
	}

	/** The item's Service and Location slots on one Manila date. */
	async slots(
		bookingId: number,
		bookingItemId: number,
		date: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<StaffSlot[]> {
		requireActor(actorId)
		const booking = await this.detailInScope(bookingId, actorId, scope)
		const item = booking.items.find(candidate => candidate.id === bookingItemId)
		if (!item) throw new ORPCError("NOT_FOUND", { message: "Booking item not found" })

		const dayStart = manilaDateTimeToUtc(date, "00:00")
		const dayEnd = new Date(dayStart.getTime() + MS_PER_DAY)
		const rows = await db
			.select()
			.from(scheduleSlots)
			.where(
				and(
					eq(scheduleSlots.serviceId, item.serviceId),
					eq(scheduleSlots.locationId, item.locationId),
					gte(scheduleSlots.startsAt, dayStart),
					lt(scheduleSlots.startsAt, dayEnd)
				)
			)
			.orderBy(asc(scheduleSlots.startsAt), asc(scheduleSlots.id))
		return rows.map(slot => ({
			id: slot.id,
			startsAt: slot.startsAt,
			endsAt: slot.endsAt,
			capacity: slot.capacity,
			bookedCount: slot.bookedCount,
			remaining: slot.capacity - slot.bookedCount,
			assignable:
				slot.id !== item.scheduleSlotId &&
				!slot.isDisabled &&
				slot.startsAt.getTime() > now.getTime() &&
				slot.bookedCount < slot.capacity,
		}))
	}

	/** Move one booked item to another slot, outside the client's limits. */
	async reschedule(
		input: StaffRescheduleInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<StaffBooking> {
		const staffId = requireActor(actorId)
		await this.detailInScope(input.bookingId, staffId, scope)
		await this.bookingService.staffRescheduleItem(input, staffId, now)
		return withoutCategory(await this.detail(input.bookingId))
	}

	/** Override: a cancelled Booking awaits payment again. */
	async reinstate(
		bookingId: number,
		reason: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<StaffBooking> {
		const staffId = requireActor(actorId)
		await this.detailInScope(bookingId, staffId, scope)
		await this.bookingService.overrideReinstate(bookingId, reason, staffId, now)
		return withoutCategory(await this.detail(bookingId))
	}

	/** Override: cancel a paid Booking. Refunding it is PAY-7's. */
	async cancel(
		bookingId: number,
		reason: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<StaffBooking> {
		const staffId = requireActor(actorId)
		await this.detailInScope(bookingId, staffId, scope)
		await this.bookingService.overrideCancel(bookingId, reason, staffId, now)
		return withoutCategory(await this.detail(bookingId))
	}

	/**
	 * Override (RON-292, R210): mark a Booking waiting for payment as paid by
	 * hand. PaymentService creates and confirms the manual Payment and audits it.
	 */
	async markPaid(
		bookingId: number,
		reason: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<StaffBooking> {
		const staffId = requireActor(actorId)
		await this.detailInScope(bookingId, staffId, scope)
		await this.paymentService.markPaidManually(bookingId, reason, staffId, now)
		return withoutCategory(await this.detail(bookingId))
	}

	/**
	 * The Booking when every item is inside the Scope. A Booking with no items
	 * (an expedite request not yet approved) has nothing staff can act on here.
	 */
	private async detailInScope(
		bookingId: number,
		actorId: string | null,
		scope: ResolvedScope
	): Promise<StaffBooking> {
		const booking = await this.detail(bookingId)
		const outside = booking.items.some(
			item =>
				!inScope(scope, { serviceCategoryId: item.serviceCategoryId, locationId: item.locationId })
		)
		if (outside) {
			await denyOutsideScope(this.auditService, actorId, {
				type: "booking",
				id: booking.id,
				notFoundMessage: BOOKING_NOT_FOUND,
			})
		}
		return withoutCategory(booking)
	}

	private async detail(bookingId: number): Promise<ScopedBooking> {
		const [booking] = await db
			.select({
				id: bookings.id,
				referenceNumber: bookings.referenceNumber,
				status: bookings.status,
				kind: bookings.kind,
				clientName: users.name,
				clientEmail: users.email,
				clientMobile: users.mobile,
				totalCentavos: bookings.totalCentavos,
				holdExpiresAt: bookings.holdExpiresAt,
				cancelReason: bookings.cancelReason,
				cancelledAt: bookings.cancelledAt,
				createdAt: bookings.createdAt,
			})
			.from(bookings)
			.innerJoin(users, eq(users.id, bookings.clientId))
			.where(eq(bookings.id, bookingId))
			.limit(1)
		if (!booking) throw bookingNotFound()

		const items = await db
			.select({
				id: bookingItems.id,
				serviceId: bookingItems.serviceId,
				serviceName: services.name,
				serviceCategoryId: services.serviceCategoryId,
				locationId: bookingItems.locationId,
				locationName: locations.name,
				status: bookingItems.status,
				feeCentavos: bookingItems.feeCentavos,
				scheduleSlotId: bookingItems.scheduleSlotId,
				startsAt: scheduleSlots.startsAt,
				endsAt: scheduleSlots.endsAt,
				slotDisabled: scheduleSlots.isDisabled,
				rescheduleCount: bookingItems.rescheduleCount,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, bookingItems.locationId))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(eq(bookingItems.bookingId, booking.id))
			.orderBy(asc(scheduleSlots.startsAt), asc(bookingItems.id))
		if (items.length === 0) throw bookingNotFound()

		return {
			...booking,
			// PRC-2b: a mobile-only client's placeholder email is not shown.
			clientEmail: displayEmail(booking.clientEmail),
			items,
		}
	}
}

function withoutCategory(booking: ScopedBooking): StaffBooking {
	return {
		...booking,
		items: booking.items.map(({ serviceCategoryId: _category, ...item }) => item),
	}
}
