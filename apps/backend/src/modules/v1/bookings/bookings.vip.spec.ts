import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	locations,
	notifications,
	policyAcceptances,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { PolicyService } from "@/common/policy/policy.service"
import { loadPoliciesForServices } from "@/modules/v1/policies/policy-document-rules"
import { bindDbBackedTests } from "@/testing/db-ready"

import { BookingService } from "./bookings.service"

/**
 * BKG-7: VIP Bookings against a real database. Going over capacity, the daily
 * limit count and the justification column can only be shown on Postgres.
 * Everything runs at a clock in 2032 on this file's own Service and Location,
 * so no real booking or slot is ever touched.
 */
jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			public readonly options: { message: string; data?: unknown }
		) {
			super(options.message)
		}
	},
}))
jest.mock("@/common/policy/policy.service", () => ({
	PolicyService: jest.fn(),
}))

function must<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Expected a row")
	return value
}

/** Monday 5 January 2032, 09:00 in Manila. */
const NOW = new Date("2032-01-05T01:00:00.000Z")
/** Wednesday 7 January 2032, 09:00 in Manila. */
const MORNING = new Date("2032-01-07T01:00:00.000Z")
/** Thursday 8 January 2032, 09:00 in Manila. */
const NEXT_DAY = new Date("2032-01-08T01:00:00.000Z")
const HOUR = 3_600_000
const JUSTIFICATION = "Department of Health Secretary, per BOQ Director's memo 2032-01"

describe("BookingService VIP bookings (BKG-7)", () => {
	const marker = `bkg7-${process.pid}`
	const dbTests = bindDbBackedTests({
		label: "bkg7",
		relations: [
			"users",
			"locations",
			"service_categories",
			"services",
			"schedule_slots",
			"bookings",
			"booking_items",
			"policy_acceptances",
			"policy_documents",
			"notifications",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const fixture = {
		clientIds: [`${marker}-client-a`, `${marker}-client-b`, `${marker}-client-c`],
		staffId: `${marker}-staff`,
		locationId: 0,
		categoryId: 0,
		serviceId: 0,
		otherServiceId: 0,
	}
	const created = { slotIds: [] as number[] }
	let slotOffset = 0

	let audit: { record: jest.Mock }
	let policies: Record<string, unknown>
	let service: BookingService
	let acceptedPolicyDocumentIds: number[] = []

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return

		await db.insert(users).values([
			...fixture.clientIds.map((id, index) => ({
				id,
				name: `BKG-7 client ${index}`,
				email: `${id}@example.test`,
			})),
			{ id: fixture.staffId, name: "BKG-7 officer", email: `${marker}-staff@example.test` },
		])
		const [location] = await db
			.insert(locations)
			.values({
				code: `V${process.pid}`,
				name: `${marker} office`,
				address: "Test",
				region: "Test",
			})
			.returning({ id: locations.id })
		const [category] = await db
			.insert(serviceCategories)
			.values({ code: marker, name: marker })
			.returning({ id: serviceCategories.id })
		const serviceRows = await db
			.insert(services)
			.values([
				{
					serviceCategoryId: must(category).id,
					code: `${marker}-svc`.toUpperCase(),
					name: `${marker} service`,
					feeCentavos: 150000,
				},
				{
					serviceCategoryId: must(category).id,
					code: `${marker}-other`.toUpperCase(),
					name: `${marker} other service`,
					feeCentavos: 50000,
				},
			])
			.returning({ id: services.id })
		fixture.locationId = must(location).id
		fixture.categoryId = must(category).id
		fixture.serviceId = must(serviceRows[0]).id
		fixture.otherServiceId = must(serviceRows[1]).id
		acceptedPolicyDocumentIds = (
			await loadPoliciesForServices(db, [fixture.serviceId, fixture.otherServiceId], "2032-01-05")
		).map(policy => policy.id)
	})

	beforeEach(() => {
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		policies = { "booking.hold_minutes": 30, "booking.vip_daily_limit": 2 }
		const policyService = {
			get: jest.fn((key: string) => Promise.resolve(policies[key])),
		} as unknown as PolicyService
		service = new BookingService(audit as unknown as AuditService, policyService)
	})

	afterEach(async () => {
		if (!dbTests.ready) return
		const allUsers = [...fixture.clientIds, fixture.staffId]
		await db.delete(notifications).where(inArray(notifications.userId, allUsers))
		const rows = await db
			.select({ id: bookings.id })
			.from(bookings)
			.where(inArray(bookings.clientId, fixture.clientIds))
		const ids = rows.map(row => row.id)
		if (ids.length) {
			await db.delete(bookingItems).where(inArray(bookingItems.bookingId, ids))
			await db.delete(policyAcceptances).where(inArray(policyAcceptances.bookingId, ids))
			await db.delete(bookings).where(inArray(bookings.id, ids))
		}
		if (created.slotIds.length) {
			await db.delete(scheduleSlots).where(inArray(scheduleSlots.id, created.slotIds))
		}
		created.slotIds = []
	})

	afterAll(async () => {
		if (dbTests.ready) {
			await db
				.delete(services)
				.where(inArray(services.id, [fixture.serviceId, fixture.otherServiceId]))
			await db.delete(serviceCategories).where(eq(serviceCategories.id, fixture.categoryId))
			await db.delete(locations).where(eq(locations.id, fixture.locationId))
			await db.delete(users).where(inArray(users.id, [...fixture.clientIds, fixture.staffId]))
		}
		if (dbTests.connected) await db.$client.end()
	})

	async function makeSlot(options: {
		startsAt?: Date
		capacity?: number
		bookedCount?: number
		isDisabled?: boolean
		serviceId?: number
	}) {
		// Each slot gets its own start second: slots are unique per start time.
		const startsAt = new Date((options.startsAt ?? MORNING).getTime() + slotOffset++ * 1000)
		const [slot] = await db
			.insert(scheduleSlots)
			.values({
				serviceId: options.serviceId ?? fixture.serviceId,
				locationId: fixture.locationId,
				startsAt,
				endsAt: new Date(startsAt.getTime() + HOUR),
				capacity: options.capacity ?? 5,
				bookedCount: options.bookedCount ?? 5,
				isDisabled: options.isDisabled ?? false,
			})
			.returning()
		created.slotIds.push(must(slot).id)
		return must(slot)
	}

	function vipBooking(slotIds: number[], clientId = fixture.clientIds[0] as string) {
		return service.create(
			{
				items: slotIds.map(scheduleSlotId => ({ scheduleSlotId })),
				acceptedPolicyDocumentIds,
			},
			fixture.staffId,
			NOW,
			{ kind: "vip", clientId, justification: JUSTIFICATION }
		)
	}

	async function slotCount(id: number) {
		const [row] = await db
			.select({ bookedCount: scheduleSlots.bookedCount })
			.from(scheduleSlots)
			.where(eq(scheduleSlots.id, id))
		return must(row).bookedCount
	}

	itDb(
		"books the client into a full slot, over capacity, awaiting payment with a hold",
		async () => {
			const full = await makeSlot({ capacity: 5, bookedCount: 5 })

			const booking = await vipBooking([full.id])

			expect(booking).toMatchObject({
				kind: "vip",
				status: "pending_payment",
				holdExpiresAt: new Date(NOW.getTime() + 30 * 60_000),
				totalCentavos: 150000,
			})
			expect(await slotCount(full.id)).toBe(6)
			const [row] = await db.select().from(bookings).where(eq(bookings.id, booking.id))
			// The Booking returned to staff does not carry the client id; the row does.
			expect(row).toMatchObject({
				clientId: fixture.clientIds[0],
				createdBy: fixture.staffId,
				vipJustification: JUSTIFICATION,
			})
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "booking.create",
					actorId: fixture.staffId,
					newValue: expect.objectContaining({
						kind: "vip",
						clientId: fixture.clientIds[0],
						createdBy: fixture.staffId,
						vipJustification: JUSTIFICATION,
					}),
				}),
				expect.anything()
			)
		}
	)

	itDb("still refuses a full slot for a regular booking", async () => {
		const full = await makeSlot({ capacity: 5, bookedCount: 5 })
		await expect(
			service.create(
				{ items: [{ scheduleSlotId: full.id }], acceptedPolicyDocumentIds },
				fixture.clientIds[0] as string,
				NOW
			)
		).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("full") })
		expect(await slotCount(full.id)).toBe(5)
	})

	itDb(
		"refuses once the Location's daily limit is reached for that day, and counts only that day",
		async () => {
			const first = await makeSlot({})
			const second = await makeSlot({})
			const third = await makeSlot({})
			const nextDay = await makeSlot({ startsAt: NEXT_DAY })
			await vipBooking([first.id], fixture.clientIds[0])
			await vipBooking([second.id], fixture.clientIds[1])

			await expect(vipBooking([third.id], fixture.clientIds[2])).rejects.toMatchObject({
				code: "CONFLICT",
				options: expect.objectContaining({ data: { vipDailyLimit: 2, used: 2 } }),
			})
			expect(await slotCount(third.id)).toBe(5)

			// Another day at the same Location has its own count.
			await expect(vipBooking([nextDay.id], fixture.clientIds[2])).resolves.toMatchObject({
				kind: "vip",
			})
		}
	)

	itDb("does not count a cancelled VIP booking", async () => {
		const first = await makeSlot({})
		const second = await makeSlot({})
		const third = await makeSlot({})
		const cancelled = await vipBooking([first.id], fixture.clientIds[0])
		await db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, cancelled.id))
		await vipBooking([second.id], fixture.clientIds[1])

		await expect(vipBooking([third.id], fixture.clientIds[2])).resolves.toMatchObject({
			kind: "vip",
		})
	})

	itDb("allows no VIP booking when the limit is 0", async () => {
		policies["booking.vip_daily_limit"] = 0
		const slot = await makeSlot({})
		await expect(vipBooking([slot.id])).rejects.toMatchObject({ code: "CONFLICT" })
	})

	itDb("books one service only, and never a disabled or started slot", async () => {
		const first = await makeSlot({})
		const other = await makeSlot({ serviceId: fixture.otherServiceId })
		const disabled = await makeSlot({ isDisabled: true })
		const started = await makeSlot({ startsAt: new Date(NOW.getTime() - HOUR) })

		await expect(vipBooking([first.id, other.id])).rejects.toMatchObject({ code: "BAD_REQUEST" })
		for (const slot of [disabled, started]) {
			await expect(vipBooking([slot.id])).rejects.toMatchObject({ code: "CONFLICT" })
			expect(await slotCount(slot.id)).toBe(5)
		}
	})

	itDb("keeps the one-unpaid-booking rule for the client", async () => {
		const first = await makeSlot({})
		const second = await makeSlot({ startsAt: NEXT_DAY })
		const unpaid = await vipBooking([first.id])

		await expect(vipBooking([second.id])).rejects.toMatchObject({
			code: "CONFLICT",
			message: expect.stringContaining(unpaid.referenceNumber),
		})
	})
})
