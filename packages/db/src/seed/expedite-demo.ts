import { and, eq, gte, inArray, like, lt, sql } from "drizzle-orm"

import {
	auditLog,
	bookingItems,
	bookings,
	expediteRequests,
	locations,
	notifications,
	scheduleSlots,
	services,
} from "../schema.js"
import { SEED_USER_AGENT_PREFIX, writeSeedAuditEntries, type SeedAuditEntry } from "./audit.js"
import type { SeedContext, SeedModule, SeedTx } from "./context.js"
import { stableReferenceSuffix } from "./random.js"
import {
	BASE_ADMIN_ID,
	BOOKABLE_SERVICE_CODES,
	DEMO_LOCATION_CODES,
	nextWeekday,
	SLOT_HOURS,
} from "./reference.js"
import { addDays, isoDate, manilaTime, yymmdd, type ManilaDay } from "./time.js"
import { HISTORY_CLIENTS } from "./users.js"

/**
 * RON-297 (TOR R088, R106, R111): data an expedite booking demo needs, on top
 * of the history. Relative to the day of the run (Asia/Manila):
 *
 * - The **fully booked day** (the first weekday a week from today): every
 *   slot of every bookable Service at Manila, Cebu, Davao and Clark is full.
 *   A slot that already had bookings gets its capacity lowered to them; an
 *   empty slot gets capacity 1 and one unpaid "pay at the cashier" booking.
 *   Those bookings are grouped so each holds one slot per Service at
 *   different hours (six per station), spread over the history clients.
 * - The **closed day** (the next weekday after that): every slot of every
 *   bookable Service at the four stations is blocked (SCH-2), as for a holiday.
 * - Expedite requests that follow the rule: waiting (Water Testing at Cebu on
 *   the fully booked day), approved (Water Testing at Davao, placed one over
 *   capacity on the fully booked day, to pay at the cashier) and rejected
 *   (Sanitary Permit at Clark on the closed day), each with its audit entries
 *   and, once decided, the client's email.
 *
 * Idempotent: each fully booked and closed day leaves a keyed audit row; a
 * re-run finds one that is today or later and changes nothing, and only a
 * run after that day has passed prepares a new one. The requests are written
 * once per database (their clients have no other expedite booking).
 */

const MINUTE = 60_000

/** Filler bookings per station: one per slot hour. */
const FILLERS_PER_STATION = SLOT_HOURS.length

/**
 * History clients that hold the fillers. Clients 19-23 are skipped: the
 * history's own expedite requests belong to them, and a booking of theirs
 * would block approving those (RON-250, one active schedule per client).
 */
const FILLER_CLIENT_IDS = HISTORY_CLIENTS.map(client => client.id).filter(
	(_, index) => index < 18 || index > 22
)

export const EXPEDITE_DEMO_CLIENT_IDS = {
	pending: "demo-client-expedite-pending",
	approved: "demo-client-expedite-approved",
	rejected: "demo-client-expedite-rejected",
} as const

const CLOSED_REASON = "Station closed for a holiday (demo)"

/** The first weekday a week from today: every slot is full. */
export function fullyBookedDay(today: ManilaDay): ManilaDay {
	return nextWeekday(addDays(today, 7))
}

/** The weekday after the fully booked day: every slot is blocked. */
export function closedDay(today: ManilaDay): ManilaDay {
	return nextWeekday(addDays(fullyBookedDay(today), 1))
}

/** Printed in the summary, and read by the DB spec. */
export const EXPEDITE_SUMMARY_KEY = "expedite: fully booked day (all services, MNL/CEB/DVO/CRK)"

interface Lookup {
	serviceIds: Map<string, number>
	serviceFees: Map<number, number>
	locationIds: Map<string, number>
}

async function lookup(tx: SeedTx): Promise<Lookup> {
	const serviceRows = await tx
		.select({ id: services.id, code: services.code, fee: services.feeCentavos })
		.from(services)
		.where(inArray(services.code, [...BOOKABLE_SERVICE_CODES]))
	const locationRows = await tx
		.select({ id: locations.id, code: locations.code })
		.from(locations)
		.where(inArray(locations.code, [...DEMO_LOCATION_CODES]))
	return {
		serviceIds: new Map(serviceRows.map(row => [row.code, row.id])),
		serviceFees: new Map(serviceRows.map(row => [row.id, row.fee])),
		locationIds: new Map(locationRows.map(row => [row.code, row.id])),
	}
}

function referenceFor(key: string, createdAt: Date): string {
	const shifted = new Date(createdAt.getTime() + 8 * 60 * MINUTE)
	const day = {
		year: shifted.getUTCFullYear(),
		month: shifted.getUTCMonth() + 1,
		day: shifted.getUTCDate(),
	}
	return `QSPS-${yymmdd(day)}-${stableReferenceSuffix(key)}`
}

/**
 * The latest day this module already prepared (`full` or `closed`), read
 * from its audit rows' keys, when it is today or later.
 */
async function preparedDay(tx: SeedTx, kind: "full" | "closed", today: ManilaDay) {
	const prefix = `${SEED_USER_AGENT_PREFIX}expedite-demo:${kind}:`
	const rows = await tx
		.select({ userAgent: auditLog.userAgent })
		.from(auditLog)
		.where(like(auditLog.userAgent, `${prefix}%`))
	const days = rows
		.map(row => (row.userAgent ?? "").slice(prefix.length, prefix.length + 10))
		.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= isoDate(today))
		.sort()
	return days.at(-1) ?? null
}

function parseDay(date: string): ManilaDay {
	const [year = 0, month = 1, day = 1] = date.split("-").map(Number)
	return { year, month, day }
}

async function existingReferences(tx: SeedTx, references: string[]): Promise<Set<string>> {
	if (references.length === 0) return new Set()
	const rows = await tx
		.select({ referenceNumber: bookings.referenceNumber })
		.from(bookings)
		.where(inArray(bookings.referenceNumber, references))
	return new Set(rows.map(row => row.referenceNumber))
}

/** Fill every slot of the day at the four stations. Returns how many filler bookings were written. */
async function fillDay(tx: SeedTx, ids: Lookup, day: ManilaDay, audit: SeedAuditEntry[]) {
	const dayKey = isoDate(day)
	// The fillers were "booked" a few days before today's run; fixed per day.
	const createdAt = manilaTime(addDays(day, -10), 9)
	const plannedKeys = DEMO_LOCATION_CODES.flatMap(code =>
		Array.from(
			{ length: FILLERS_PER_STATION },
			(_, index) => `expedite-demo:full:${dayKey}:${code}:${index}`
		)
	)
	const existing = await existingReferences(
		tx,
		plannedKeys.map(key => referenceFor(key, createdAt))
	)
	if (existing.size > 0) return 0

	const serviceOrder = BOOKABLE_SERVICE_CODES.map(code => ids.serviceIds.get(code)).filter(
		(id): id is number => id !== undefined
	)
	const start = manilaTime(day, 0)
	const end = manilaTime(addDays(day, 1), 0)
	let written = 0

	for (const [stationIndex, code] of DEMO_LOCATION_CODES.entries()) {
		const locationId = ids.locationIds.get(code)
		if (locationId === undefined) continue
		const slots = await tx
			.select()
			.from(scheduleSlots)
			.where(
				and(
					eq(scheduleSlots.locationId, locationId),
					inArray(scheduleSlots.serviceId, serviceOrder),
					gte(scheduleSlots.startsAt, start),
					lt(scheduleSlots.startsAt, end)
				)
			)

		// Filler booking k takes Service s at hour (k - s) mod 6: one slot per
		// Service, each at a different hour.
		const itemsByFiller = new Map<number, Array<{ slotId: number; serviceId: number }>>()
		for (const slot of slots) {
			if (slot.isDisabled || slot.bookedCount >= slot.capacity) continue
			if (slot.bookedCount > 0) {
				// Already partly booked: no new place, the capacity meets the bookings.
				await tx
					.update(scheduleSlots)
					.set({ capacity: slot.bookedCount, updatedAt: createdAt })
					.where(eq(scheduleSlots.id, slot.id))
				continue
			}
			const serviceIndex = serviceOrder.indexOf(slot.serviceId)
			const hour = Number(
				new Intl.DateTimeFormat("en-GB", {
					timeZone: "Asia/Manila",
					hour: "2-digit",
					hourCycle: "h23",
				}).format(slot.startsAt)
			)
			const hourIndex = Math.max(0, SLOT_HOURS.indexOf(hour as (typeof SLOT_HOURS)[number]))
			const filler = (serviceIndex + hourIndex) % FILLERS_PER_STATION
			itemsByFiller.set(filler, [
				...(itemsByFiller.get(filler) ?? []),
				{ slotId: slot.id, serviceId: slot.serviceId },
			])
		}

		for (const [filler, items] of itemsByFiller) {
			const key = `expedite-demo:full:${dayKey}:${code}:${filler}`
			const clientId =
				FILLER_CLIENT_IDS[
					(stationIndex * FILLERS_PER_STATION + filler) % FILLER_CLIENT_IDS.length
				] ?? BASE_ADMIN_ID
			const total = items.reduce((sum, item) => sum + (ids.serviceFees.get(item.serviceId) ?? 0), 0)
			const [booking] = await tx
				.insert(bookings)
				.values({
					referenceNumber: referenceFor(key, createdAt),
					clientId,
					status: "pending_payment",
					kind: "regular",
					totalCentavos: total,
					holdExpiresAt: null,
					payOnsite: true,
					createdBy: clientId,
					createdAt,
					updatedAt: createdAt,
				})
				.returning({ id: bookings.id })
			if (!booking) continue
			for (const item of items) {
				await tx.insert(bookingItems).values({
					bookingId: booking.id,
					serviceId: item.serviceId,
					scheduleSlotId: item.slotId,
					locationId,
					feeCentavos: ids.serviceFees.get(item.serviceId) ?? 0,
					status: "booked",
					createdAt,
					updatedAt: createdAt,
				})
				// One place, and the slot's whole capacity.
				await tx
					.update(scheduleSlots)
					.set({ capacity: 1, bookedCount: 1, updatedAt: createdAt })
					.where(eq(scheduleSlots.id, item.slotId))
			}
			written += 1
		}

		audit.push({
			key: `expedite-demo:full:${dayKey}:${code}`,
			domain: "schedules",
			action: "schedule.slots.capacity.bulk_update",
			actorId: BASE_ADMIN_ID,
			targetType: "location",
			targetId: String(locationId),
			newValue: { date: dayKey, note: "Demo: capacity lowered to the bookings, day fully booked" },
			createdAt,
		})
	}
	return written
}

/** Block every slot of the bookable Services at the four stations on one day (SCH-2). */
async function closeDay(tx: SeedTx, ids: Lookup, day: ManilaDay, audit: SeedAuditEntry[]) {
	const dayKey = isoDate(day)
	const blockedAt = manilaTime(addDays(day, -9), 10)
	const serviceIdList = [...ids.serviceIds.values()]
	for (const code of DEMO_LOCATION_CODES) {
		const locationId = ids.locationIds.get(code)
		if (locationId === undefined) continue
		const changed = await tx
			.update(scheduleSlots)
			.set({ isDisabled: true, disabledReason: CLOSED_REASON, updatedAt: blockedAt })
			.where(
				and(
					eq(scheduleSlots.locationId, locationId),
					inArray(scheduleSlots.serviceId, serviceIdList),
					gte(scheduleSlots.startsAt, manilaTime(day, 0)),
					lt(scheduleSlots.startsAt, manilaTime(addDays(day, 1), 0)),
					eq(scheduleSlots.isDisabled, false)
				)
			)
			.returning({ id: scheduleSlots.id })
		if (changed.length === 0) continue
		audit.push({
			key: `expedite-demo:closed:${dayKey}:${code}`,
			domain: "schedules",
			action: "schedule.date.block",
			actorId: BASE_ADMIN_ID,
			targetType: "location",
			targetId: String(locationId),
			newValue: { date: dayKey, disabledCount: changed.length },
			reason: CLOSED_REASON,
			createdAt: blockedAt,
		})
	}
}

interface RequestPlan {
	name: "pending" | "approved" | "rejected"
	clientId: string
	serviceCode: string
	locationCode: string
	requestedDate: ManilaDay
	reason: string
	/** Approved: the slot hour on the requested date it was placed in. */
	approvedHour?: number
	rejectionReason?: string
}

/** One expedite request per state, consistent with the expedite date rule. */
async function seedRequests(
	context: SeedContext,
	ids: Lookup,
	full: ManilaDay,
	closed: ManilaDay,
	audit: SeedAuditEntry[]
): Promise<number> {
	const { tx, now } = context
	const fullKey = isoDate(full)
	const plans: RequestPlan[] = [
		{
			name: "pending",
			clientId: EXPEDITE_DEMO_CLIENT_IDS.pending,
			serviceCode: "WATER-TESTING",
			locationCode: "CEB",
			requestedDate: full,
			reason: `Demo: export shipment leaves on ${isoDate(addDays(full, 2))}; the water analysis is required before loading.`,
		},
		{
			name: "approved",
			clientId: EXPEDITE_DEMO_CLIENT_IDS.approved,
			serviceCode: "WATER-TESTING",
			locationCode: "DVO",
			requestedDate: full,
			reason: "Demo: buyer audit moved forward; results needed this week.",
			approvedHour: 8,
		},
		{
			name: "rejected",
			clientId: EXPEDITE_DEMO_CLIENT_IDS.rejected,
			serviceCode: "SANITARY-PERMIT",
			locationCode: "CRK",
			requestedDate: closed,
			reason: "Demo: restaurant opening on the following Monday.",
			rejectionReason: "The Clark station is closed that day. Please book the next open date.",
		},
	]

	const createdAt = new Date(now.getTime() - 26 * 60 * MINUTE)
	const decidedAt = new Date(now.getTime() - 20 * 60 * MINUTE)
	let written = 0
	for (const plan of plans) {
		const key = `expedite-demo:request:${fullKey}:${plan.name}`
		const referenceNumber = referenceFor(key, createdAt)
		// Once per database: this client's only expedite booking.
		const [already] = await tx
			.select({ id: bookings.id })
			.from(bookings)
			.where(and(eq(bookings.clientId, plan.clientId), eq(bookings.kind, "expedite")))
			.limit(1)
		if (already) continue
		const serviceId = ids.serviceIds.get(plan.serviceCode)
		const locationId = ids.locationIds.get(plan.locationCode)
		if (serviceId === undefined || locationId === undefined) continue
		const fee = ids.serviceFees.get(serviceId) ?? 0

		let slotId: number | null = null
		if (plan.approvedHour !== undefined) {
			const [slot] = await tx
				.select({ id: scheduleSlots.id })
				.from(scheduleSlots)
				.where(
					and(
						eq(scheduleSlots.serviceId, serviceId),
						eq(scheduleSlots.locationId, locationId),
						eq(scheduleSlots.startsAt, manilaTime(plan.requestedDate, plan.approvedHour))
					)
				)
				.limit(1)
			if (!slot) continue
			slotId = slot.id
		}

		const status =
			plan.name === "pending"
				? "pending_approval"
				: plan.name === "approved"
					? "pending_payment"
					: "rejected"
		const [booking] = await tx
			.insert(bookings)
			.values({
				referenceNumber,
				clientId: plan.clientId,
				status,
				kind: "expedite",
				totalCentavos: fee,
				holdExpiresAt: null,
				// Approved: paid at the cashier, so no online hold runs out during the demo.
				payOnsite: plan.name === "approved",
				createdBy: plan.clientId,
				createdAt,
				updatedAt: plan.name === "pending" ? createdAt : decidedAt,
			})
			.returning({ id: bookings.id })
		if (!booking) continue
		written += 1

		await tx.insert(expediteRequests).values({
			bookingId: booking.id,
			serviceId,
			locationId,
			requestedDate: isoDate(plan.requestedDate),
			reason: plan.reason,
			decidedBy: plan.name === "pending" ? null : BASE_ADMIN_ID,
			decidedAt: plan.name === "pending" ? null : decidedAt,
			rejectionReason: plan.rejectionReason ?? null,
			createdAt,
			updatedAt: plan.name === "pending" ? createdAt : decidedAt,
		})

		if (slotId !== null) {
			// Approval places it even in a full slot: one over capacity (BKG-6).
			await tx.insert(bookingItems).values({
				bookingId: booking.id,
				serviceId,
				scheduleSlotId: slotId,
				locationId,
				feeCentavos: fee,
				status: "booked",
				createdAt: decidedAt,
				updatedAt: decidedAt,
			})
			await tx
				.update(scheduleSlots)
				.set({ bookedCount: sql`${scheduleSlots.bookedCount} + 1`, updatedAt: decidedAt })
				.where(eq(scheduleSlots.id, slotId))
		}

		audit.push({
			key: `${key}:request`,
			domain: "bookings",
			action: "booking.expedite.request",
			actorId: plan.clientId,
			targetType: "booking",
			targetId: String(booking.id),
			newValue: {
				id: booking.id,
				referenceNumber,
				status: "pending_approval",
				kind: "expedite",
				serviceId,
				locationId,
				requestedDate: isoDate(plan.requestedDate),
				totalCentavos: fee,
				hasTravelDocument: false,
				dateStatus: plan.name === "rejected" ? "closed" : "fully_booked",
			},
			createdAt,
		})
		if (plan.name !== "pending") {
			audit.push({
				key: `${key}:decision`,
				domain: "bookings",
				action: plan.name === "approved" ? "booking.expedite.approve" : "booking.expedite.reject",
				actorId: BASE_ADMIN_ID,
				targetType: "booking",
				targetId: String(booking.id),
				oldValue: { status: "pending_approval" },
				newValue:
					plan.name === "approved"
						? { status: "pending_payment", scheduleSlotId: slotId, overCapacity: true }
						: { status: "rejected", reason: plan.rejectionReason },
				createdAt: decidedAt,
			})
			await tx
				.insert(notifications)
				.values({
					userId: plan.clientId,
					channel: "email",
					template: "expedite_decision",
					payload: { bookingId: booking.id, referenceNumber },
					status: "sent",
					attempts: 1,
					dedupeKey: `seed:${key}:email:expedite_decision`,
					nextAttemptAt: decidedAt,
					createdAt: decidedAt,
				})
				.onConflictDoNothing({ target: notifications.dedupeKey })
		}
	}
	return written
}

export const expediteDemoModule: SeedModule = {
	name: "expedite-demo",
	async run(context) {
		const { tx, today, summary } = context
		const ids = await lookup(tx)
		const audit: SeedAuditEntry[] = []

		const preparedFull = await preparedDay(tx, "full", today)
		const full = preparedFull ? parseDay(preparedFull) : fullyBookedDay(today)
		const fillers = preparedFull ? 0 : await fillDay(tx, ids, full, audit)

		const preparedClosed = await preparedDay(tx, "closed", today)
		const closed = preparedClosed ? parseDay(preparedClosed) : closedDay(today)
		if (!preparedClosed) await closeDay(tx, ids, closed, audit)

		const requests = await seedRequests(context, ids, full, closed, audit)
		await writeSeedAuditEntries(tx, audit)

		summary[EXPEDITE_SUMMARY_KEY] = isoDate(full)
		summary["expedite: closed day (all services, MNL/CEB/DVO/CRK)"] = isoDate(closed)
		summary["expedite: new filler bookings"] = fillers
		summary["expedite: new requests (pending, approved, rejected)"] = requests
	},
}
