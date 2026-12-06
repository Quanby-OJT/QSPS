import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	locations,
	payments,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { NotificationService } from "@/common/notifications/notification.service"
import type { PolicyService } from "@/common/policy/policy.service"
import { bindDbBackedTests } from "@/testing/db-ready"

import { BookingService } from "./bookings.service"

/**
 * BKG-8: staff reschedule and override against a real database. The slot
 * counts and the row locks can only be shown on Postgres. Everything runs at a
 * clock in 2032 on this file's own Service and Location, so no real booking
 * or slot is ever touched. Notifications are spied on, not sent.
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
const HOUR = 3_600_000
const REASON = "Slot closed for a typhoon; client agreed by phone"

describe("BookingService staff reschedule and override (BKG-8)", () => {
	const marker = `bkg8-${process.pid}`
	const dbTests = bindDbBackedTests({
		label: "bkg8",
		relations: [
			"users",
			"locations",
			"service_categories",
			"services",
			"schedule_slots",
			"bookings",
			"booking_items",
			"payments",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const fixture = {
		clientId: `${marker}-client`,
		staffId: `${marker}-staff`,
		locationId: 0,
		categoryId: 0,
		serviceId: 0,
		otherServiceId: 0,
	}
	const created = { slotIds: [] as number[] }
	let slotOffset = 0
	let bookingCounter = 0

	let audit: { record: jest.Mock }
	let notify: jest.SpyInstance
	let service: BookingService

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return

		await db.insert(users).values([
			{ id: fixture.clientId, name: "BKG-8 client", email: `${marker}-client@example.test` },
			{ id: fixture.staffId, name: "BKG-8 officer", email: `${marker}-staff@example.test` },
		])
		const [location] = await db
			.insert(locations)
			.values({
				code: `O${process.pid}`,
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
	})

	beforeEach(() => {
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		notify = jest.spyOn(NotificationService, "enqueue").mockResolvedValue(undefined)
		const policyService = {
			get: jest.fn((key: string) =>
				Promise.resolve({ "booking.hold_minutes": 30 }[key as "booking.hold_minutes"])
			),
		} as unknown as PolicyService
		service = new BookingService(audit as unknown as AuditService, policyService)
	})

	afterEach(async () => {
		jest.restoreAllMocks()
		if (!dbTests.ready) return
		const rows = await db
			.select({ id: bookings.id })
			.from(bookings)
			.where(eq(bookings.clientId, fixture.clientId))
		const ids = rows.map(row => row.id)
		if (ids.length) {
			await db.delete(payments).where(inArray(payments.bookingId, ids))
			await db.delete(bookingItems).where(inArray(bookingItems.bookingId, ids))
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
			await db.delete(users).where(inArray(users.id, [fixture.clientId, fixture.staffId]))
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
				bookedCount: options.bookedCount ?? 1,
				isDisabled: options.isDisabled ?? false,
			})
			.returning()
		created.slotIds.push(must(slot).id)
		return must(slot)
	}

	/** A Booking in the given state with one booked item per slot. */
	async function makeBooking(
		status: "pending_payment" | "paid" | "cancelled",
		slotIds: number[],
		itemStatus: "booked" | "checked_in" = "booked"
	) {
		const [booking] = await db
			.insert(bookings)
			.values({
				referenceNumber: `QSPS-320105-${String(process.pid % 1000).padStart(3, "0")}${String(bookingCounter++).padStart(3, "0")}`,
				clientId: fixture.clientId,
				createdBy: fixture.clientId,
				status,
				totalCentavos: 150000 * slotIds.length,
				holdExpiresAt: status === "pending_payment" ? new Date(NOW.getTime() + HOUR) : null,
				cancelReason: status === "cancelled" ? "hold_expired" : null,
				cancelledAt: status === "cancelled" ? NOW : null,
			})
			.returning()
		await db.insert(bookingItems).values(
			slotIds.map(scheduleSlotId => ({
				bookingId: must(booking).id,
				serviceId: fixture.serviceId,
				scheduleSlotId,
				locationId: fixture.locationId,
				feeCentavos: 150000,
				status: itemStatus,
				rescheduleCount: 2,
			}))
		)
		return must(booking)
	}

	async function itemsOf(bookingId: number) {
		return db.select().from(bookingItems).where(eq(bookingItems.bookingId, bookingId))
	}

	async function slotCount(id: number) {
		const [row] = await db
			.select({ bookedCount: scheduleSlots.bookedCount })
			.from(scheduleSlots)
			.where(eq(scheduleSlots.id, id))
		return must(row).bookedCount
	}

	async function bookingRow(id: number) {
		const [row] = await db.select().from(bookings).where(eq(bookings.id, id))
		return must(row)
	}

	describe("staffRescheduleItem", () => {
		itDb(
			"moves the item past the client's limit, adjusts both slots, audits and notifies",
			async () => {
				// The client used up their reschedules and the old slot was closed.
				const oldSlot = await makeSlot({ bookedCount: 1, isDisabled: true })
				const newSlot = await makeSlot({ bookedCount: 2 })
				const booking = await makeBooking("paid", [oldSlot.id])
				const [item] = await itemsOf(booking.id)

				await service.staffRescheduleItem(
					{
						bookingId: booking.id,
						bookingItemId: must(item).id,
						scheduleSlotId: newSlot.id,
						reason: REASON,
					},
					fixture.staffId,
					NOW
				)

				const [moved] = await itemsOf(booking.id)
				expect(moved).toMatchObject({ scheduleSlotId: newSlot.id, rescheduleCount: 2 })
				expect(await slotCount(oldSlot.id)).toBe(0)
				expect(await slotCount(newSlot.id)).toBe(3)
				expect(audit.record).toHaveBeenCalledWith(
					expect.objectContaining({
						action: "booking_item.staff_reschedule",
						actorId: fixture.staffId,
						reason: REASON,
						oldValue: expect.objectContaining({ scheduleSlotId: oldSlot.id, slotDisabled: true }),
						newValue: expect.objectContaining({ scheduleSlotId: newSlot.id }),
					}),
					expect.anything()
				)
				expect(notify).toHaveBeenCalledWith(
					expect.anything(),
					booking.id,
					"booking_rescheduled",
					expect.stringContaining("staff-rescheduled")
				)
			}
		)

		// RON-291 (R113): turning client self-reschedule off never blocks staff.
		itDb(
			"still moves the item when booking.client_reschedule_enabled is off, while the client is refused",
			async () => {
				const policyOff = {
					get: jest.fn((key: string) =>
						Promise.resolve(
							(
								{
									"booking.client_reschedule_enabled": false,
									"booking.max_reschedules": 5,
									"booking.reschedule_min_hours_before": 0,
								} as Record<string, unknown>
							)[key]
						)
					),
				} as unknown as PolicyService
				const offService = new BookingService(audit as unknown as AuditService, policyOff)
				const oldSlot = await makeSlot({ bookedCount: 1 })
				const newSlot = await makeSlot({ bookedCount: 0 })
				const booking = await makeBooking("paid", [oldSlot.id])
				const [item] = await itemsOf(booking.id)
				const move = {
					bookingId: booking.id,
					bookingItemId: must(item).id,
					scheduleSlotId: newSlot.id,
				}

				await expect(offService.rescheduleItem(move, fixture.clientId, NOW)).rejects.toMatchObject({
					code: "CONFLICT",
				})
				expect((await itemsOf(booking.id))[0]).toMatchObject({ scheduleSlotId: oldSlot.id })

				await offService.staffRescheduleItem({ ...move, reason: REASON }, fixture.staffId, NOW)

				expect((await itemsOf(booking.id))[0]).toMatchObject({ scheduleSlotId: newSlot.id })
			}
		)

		itDb("refuses a full, disabled or started slot, or another service's slot", async () => {
			const oldSlot = await makeSlot({})
			const full = await makeSlot({ capacity: 2, bookedCount: 2 })
			const disabled = await makeSlot({ isDisabled: true })
			const started = await makeSlot({ startsAt: new Date(NOW.getTime() - HOUR) })
			const other = await makeSlot({ serviceId: fixture.otherServiceId })
			const booking = await makeBooking("paid", [oldSlot.id])
			const [item] = await itemsOf(booking.id)

			for (const [target, code] of [
				[full, "CONFLICT"],
				[disabled, "CONFLICT"],
				[started, "CONFLICT"],
				[other, "BAD_REQUEST"],
			] as const) {
				await expect(
					service.staffRescheduleItem(
						{
							bookingId: booking.id,
							bookingItemId: must(item).id,
							scheduleSlotId: target.id,
							reason: REASON,
						},
						fixture.staffId,
						NOW
					)
				).rejects.toMatchObject({ code })
			}
			expect(await slotCount(oldSlot.id)).toBe(1)
			expect(await slotCount(full.id)).toBe(2)
			expect(audit.record).not.toHaveBeenCalled()
		})

		itDb("refuses a cancelled Booking or a checked-in service", async () => {
			const oldSlot = await makeSlot({})
			const newSlot = await makeSlot({})
			const cancelled = await makeBooking("cancelled", [oldSlot.id])
			const checkedIn = await makeBooking("paid", [oldSlot.id], "checked_in")

			for (const booking of [cancelled, checkedIn]) {
				const [item] = await itemsOf(booking.id)
				await expect(
					service.staffRescheduleItem(
						{
							bookingId: booking.id,
							bookingItemId: must(item).id,
							scheduleSlotId: newSlot.id,
							reason: REASON,
						},
						fixture.staffId,
						NOW
					)
				).rejects.toMatchObject({ code: "CONFLICT" })
			}
			expect(await slotCount(newSlot.id)).toBe(1)
		})
	})

	describe("overrideReinstate", () => {
		itDb(
			"puts a cancelled Booking back awaiting payment, retakes its places (over capacity too), audits and notifies",
			async () => {
				const open = await makeSlot({ capacity: 5, bookedCount: 1 })
				const full = await makeSlot({ capacity: 2, bookedCount: 2 })
				const booking = await makeBooking("cancelled", [open.id, full.id])

				await service.overrideReinstate(booking.id, REASON, fixture.staffId, NOW)

				expect(await bookingRow(booking.id)).toMatchObject({
					status: "pending_payment",
					holdExpiresAt: new Date(NOW.getTime() + 30 * 60_000),
					cancelReason: null,
					cancelledAt: null,
				})
				expect(await slotCount(open.id)).toBe(2)
				expect(await slotCount(full.id)).toBe(3)
				expect(audit.record).toHaveBeenCalledWith(
					expect.objectContaining({
						action: "booking.override.reinstate",
						actorId: fixture.staffId,
						reason: REASON,
						oldValue: expect.objectContaining({
							status: "cancelled",
							cancelReason: "hold_expired",
						}),
						newValue: expect.objectContaining({
							status: "pending_payment",
							overCapacityScheduleSlotIds: [full.id],
						}),
					}),
					expect.anything()
				)
				expect(notify).toHaveBeenCalledWith(
					expect.anything(),
					booking.id,
					"booking_reinstated",
					expect.any(String)
				)
			}
		)

		itDb("refuses a Booking that is not cancelled", async () => {
			const slot = await makeSlot({})
			const paid = await makeBooking("paid", [slot.id])

			await expect(
				service.overrideReinstate(paid.id, REASON, fixture.staffId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT" })
			expect((await bookingRow(paid.id)).status).toBe("paid")
		})

		itDb("refuses when a slot is closed or has started", async () => {
			const disabled = await makeSlot({ isDisabled: true })
			const started = await makeSlot({ startsAt: new Date(NOW.getTime() - HOUR) })

			for (const slot of [disabled, started]) {
				const booking = await makeBooking("cancelled", [slot.id])
				await expect(
					service.overrideReinstate(booking.id, REASON, fixture.staffId, NOW)
				).rejects.toMatchObject({ code: "CONFLICT" })
				expect(await slotCount(slot.id)).toBe(1)
				expect((await bookingRow(booking.id)).status).toBe("cancelled")
			}
		})

		itDb("refuses while the client has another booking awaiting payment", async () => {
			const slot = await makeSlot({})
			const cancelled = await makeBooking("cancelled", [slot.id])
			const unpaid = await makeBooking("pending_payment", [slot.id])

			await expect(
				service.overrideReinstate(cancelled.id, REASON, fixture.staffId, NOW)
			).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining(unpaid.referenceNumber),
			})
		})

		itDb("refuses when a payment for the Booking already succeeded", async () => {
			const slot = await makeSlot({})
			const cancelled = await makeBooking("cancelled", [slot.id])
			await db.insert(payments).values({
				bookingId: cancelled.id,
				channelCode: "fake",
				providerCode: "fake",
				amountCentavos: 150000,
				status: "succeeded",
			})

			await expect(
				service.overrideReinstate(cancelled.id, REASON, fixture.staffId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("Payment") })
			expect(await slotCount(slot.id)).toBe(1)
		})
	})

	describe("overrideCancel", () => {
		itDb("cancels a paid Booking, releases its places, audits and notifies", async () => {
			const first = await makeSlot({ bookedCount: 3 })
			const second = await makeSlot({ bookedCount: 1 })
			const booking = await makeBooking("paid", [first.id, second.id])

			await service.overrideCancel(booking.id, REASON, fixture.staffId, NOW)

			expect(await bookingRow(booking.id)).toMatchObject({
				status: "cancelled",
				cancelReason: "staff_override",
				cancelledAt: NOW,
			})
			expect(await slotCount(first.id)).toBe(2)
			expect(await slotCount(second.id)).toBe(0)
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "booking.override.cancel",
					actorId: fixture.staffId,
					reason: REASON,
					oldValue: { status: "paid" },
					newValue: expect.objectContaining({
						status: "cancelled",
						cancelReason: "staff_override",
					}),
				}),
				expect.anything()
			)
			expect(notify).toHaveBeenCalledWith(
				expect.anything(),
				booking.id,
				"booking_cancelled",
				expect.stringContaining("override-cancelled")
			)
		})

		itDb("refuses an unpaid Booking or one with a checked-in service", async () => {
			const slot = await makeSlot({ bookedCount: 2 })
			const unpaid = await makeBooking("pending_payment", [slot.id])
			await expect(
				service.overrideCancel(unpaid.id, REASON, fixture.staffId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT" })

			const checkedIn = await makeBooking("paid", [slot.id], "checked_in")
			await expect(
				service.overrideCancel(checkedIn.id, REASON, fixture.staffId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT" })
			expect(await slotCount(slot.id)).toBe(2)
			expect((await bookingRow(checkedIn.id)).status).toBe("paid")
		})
	})
})
