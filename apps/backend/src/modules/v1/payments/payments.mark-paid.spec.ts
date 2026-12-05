import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	locations,
	payments,
	receipts,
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

import { BookingService } from "../bookings/bookings.service"
import type { PaymentChannelService } from "./payment-channels.service"
import { MANUAL_CHANNEL_NAME, PaymentService } from "./payments.service"
import type { PaymentProviderRegistry } from "./providers/provider-registry"

/**
 * RON-292 (TOR R210): the staff "mark paid" override against a real database:
 * the manual Payment, the Booking becoming paid and the e-Receipt are written
 * together, and a second attempt never posts a second payment. Everything
 * runs on this file's own client, Service, Location and slot, at a clock in
 * 2032, so no real booking is touched. Notifications are spied on, not sent.
 * (Permission: staff-bookings.controller.spec.ts; missing reason:
 * StaffOverrideSchema in @repo/contracts.)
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
// Loaded through PaymentChannelService; it pulls in @repo/contracts (ESM-only oRPC).
jest.mock("@/common/change-approval/change-approval.service", () => ({
	ChangeApprovalService: jest.fn(),
}))

function must<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Expected a row")
	return value
}

/** Monday 5 January 2032, 09:00 in Manila. */
const NOW = new Date("2032-01-05T01:00:00.000Z")
const SLOT_START = new Date("2032-01-07T01:00:00.000Z")
const HOUR = 3_600_000
const REASON = "Paid at the Manila office; gateway never confirmed"

describe("PaymentService.markPaidManually (RON-292)", () => {
	const marker = `ron292-${process.pid}`
	const dbTests = bindDbBackedTests({
		label: "ron292",
		relations: [
			"users",
			"locations",
			"service_categories",
			"services",
			"schedule_slots",
			"bookings",
			"booking_items",
			"payments",
			"receipts",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const fixture = { clientId: `${marker}-client`, staffId: `${marker}-staff`, slotId: 0 }
	const ids = { locationId: 0, categoryId: 0, serviceId: 0 }
	let bookingCounter = 0
	let audit: { record: jest.Mock }
	let notify: jest.SpyInstance
	let service: PaymentService

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return

		await db.insert(users).values([
			{ id: fixture.clientId, name: "RON-292 client", email: `${marker}-client@example.test` },
			{ id: fixture.staffId, name: "RON-292 admin", email: `${marker}-staff@example.test` },
		])
		const [location] = await db
			.insert(locations)
			.values({
				code: `M${process.pid}`,
				name: `${marker} office`,
				address: "Test",
				region: "Test",
			})
			.returning({ id: locations.id })
		const [category] = await db
			.insert(serviceCategories)
			.values({ code: marker, name: marker })
			.returning({ id: serviceCategories.id })
		const [serviceRow] = await db
			.insert(services)
			.values({
				serviceCategoryId: must(category).id,
				code: `${marker}-svc`.toUpperCase(),
				name: `${marker} service`,
				feeCentavos: 150000,
			})
			.returning({ id: services.id })
		ids.locationId = must(location).id
		ids.categoryId = must(category).id
		ids.serviceId = must(serviceRow).id
		const [slot] = await db
			.insert(scheduleSlots)
			.values({
				serviceId: ids.serviceId,
				locationId: ids.locationId,
				startsAt: SLOT_START,
				endsAt: new Date(SLOT_START.getTime() + HOUR),
				capacity: 10,
				bookedCount: 3,
			})
			.returning({ id: scheduleSlots.id })
		fixture.slotId = must(slot).id
	})

	beforeEach(() => {
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		notify = jest.spyOn(NotificationService, "enqueue").mockResolvedValue(undefined)
		const bookingService = new BookingService(
			audit as unknown as AuditService,
			{ get: jest.fn() } as unknown as PolicyService
		)
		service = new PaymentService(
			audit as unknown as AuditService,
			bookingService,
			{ find: jest.fn() } as unknown as PaymentProviderRegistry,
			{} as unknown as PaymentChannelService
		)
	})

	afterEach(async () => {
		jest.restoreAllMocks()
		if (!dbTests.ready) return
		const rows = await db
			.select({ id: bookings.id })
			.from(bookings)
			.where(eq(bookings.clientId, fixture.clientId))
		const bookingIds = rows.map(row => row.id)
		if (bookingIds.length) {
			const paymentRows = await db
				.select({ id: payments.id })
				.from(payments)
				.where(inArray(payments.bookingId, bookingIds))
			const paymentIds = paymentRows.map(row => row.id)
			if (paymentIds.length)
				await db.delete(receipts).where(inArray(receipts.paymentId, paymentIds))
			await db.delete(payments).where(inArray(payments.bookingId, bookingIds))
			await db.delete(bookingItems).where(inArray(bookingItems.bookingId, bookingIds))
			await db.delete(bookings).where(inArray(bookings.id, bookingIds))
		}
	})

	afterAll(async () => {
		if (dbTests.ready) {
			await db.delete(scheduleSlots).where(eq(scheduleSlots.id, fixture.slotId))
			await db.delete(services).where(eq(services.id, ids.serviceId))
			await db.delete(serviceCategories).where(eq(serviceCategories.id, ids.categoryId))
			await db.delete(locations).where(eq(locations.id, ids.locationId))
			await db.delete(users).where(inArray(users.id, [fixture.clientId, fixture.staffId]))
		}
		if (dbTests.connected) await db.$client.end()
	})

	async function makeBooking(status: "pending_payment" | "paid" | "cancelled") {
		const [booking] = await db
			.insert(bookings)
			.values({
				referenceNumber: `QSPS-320105-${String(process.pid % 1000).padStart(3, "0")}${String(bookingCounter++).padStart(3, "0")}`,
				clientId: fixture.clientId,
				createdBy: fixture.clientId,
				status,
				totalCentavos: 150000,
				holdExpiresAt: status === "pending_payment" ? new Date(NOW.getTime() + HOUR) : null,
				cancelReason: status === "cancelled" ? "hold_expired" : null,
				cancelledAt: status === "cancelled" ? NOW : null,
			})
			.returning()
		await db.insert(bookingItems).values({
			bookingId: must(booking).id,
			serviceId: ids.serviceId,
			scheduleSlotId: fixture.slotId,
			locationId: ids.locationId,
			feeCentavos: 150000,
			status: "booked",
		})
		return must(booking)
	}

	async function paymentsOf(bookingId: number) {
		return db.select().from(payments).where(eq(payments.bookingId, bookingId))
	}

	itDb(
		"pays a waiting booking with a manual payment, issues the receipt and audits the override",
		async () => {
			const booking = await makeBooking("pending_payment")

			const result = await service.markPaidManually(booking.id, REASON, fixture.staffId, NOW)

			const [bookingRow] = await db.select().from(bookings).where(eq(bookings.id, booking.id))
			expect(bookingRow).toMatchObject({ status: "paid", holdExpiresAt: null })

			const rows = await paymentsOf(booking.id)
			expect(rows).toHaveLength(1)
			expect(rows[0]).toMatchObject({
				id: result.paymentId,
				status: "succeeded",
				providerCode: "manual",
				channelCode: "manual",
				amountCentavos: 150000,
				convenienceFeeCentavos: 0,
				isSimulated: false,
				needsReview: false,
				collectedBy: null,
			})

			const [receipt] = await db
				.select()
				.from(receipts)
				.where(eq(receipts.paymentId, result.paymentId))
			expect(receipt).toMatchObject({
				receiptNumber: result.receiptNumber,
				channelName: MANUAL_CHANNEL_NAME,
				clientName: "RON-292 client",
			})

			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "payments",
					action: "payment.mark_paid_override",
					actorId: fixture.staffId,
					targetType: "booking",
					targetId: String(booking.id),
					reason: REASON,
					oldValue: { bookingStatus: "pending_payment", paymentStatus: null },
					newValue: expect.objectContaining({
						bookingStatus: "paid",
						paymentStatus: "succeeded",
						providerCode: "manual",
						paymentId: result.paymentId,
					}),
				}),
				expect.anything()
			)
			// The normal confirm path ran: booking.paid and payment.succeeded, and the client is told.
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({ action: "booking.paid", actorId: fixture.staffId }),
				expect.anything()
			)
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({ action: "payment.succeeded", actorId: fixture.staffId }),
				expect.anything()
			)
			expect(notify).toHaveBeenCalledWith(
				expect.anything(),
				booking.id,
				"payment_received",
				`payment:${result.paymentId}:succeeded`,
				{ paymentId: result.paymentId }
			)
		}
	)

	itDb("refuses an already paid booking with 409 and posts no second payment", async () => {
		const booking = await makeBooking("pending_payment")
		await service.markPaidManually(booking.id, REASON, fixture.staffId, NOW)
		audit.record.mockClear()

		await expect(
			service.markPaidManually(booking.id, REASON, fixture.staffId, NOW)
		).rejects.toMatchObject({
			code: "CONFLICT",
			message: `Booking ${booking.referenceNumber} is already paid`,
		})

		expect(await paymentsOf(booking.id)).toHaveLength(1)
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "payment.mark_paid_override",
				outcome: "denied",
				actorId: fixture.staffId,
				reason: "already_paid",
			})
		)
	})

	itDb("refuses a booking that cannot be paid (cancelled) and writes nothing", async () => {
		const booking = await makeBooking("cancelled")

		await expect(
			service.markPaidManually(booking.id, REASON, fixture.staffId, NOW)
		).rejects.toMatchObject({ code: "CONFLICT" })

		expect(await paymentsOf(booking.id)).toHaveLength(0)
		const [bookingRow] = await db.select().from(bookings).where(eq(bookings.id, booking.id))
		expect(bookingRow?.status).toBe("cancelled")
	})

	itDb("answers 404 for an unknown booking", async () => {
		await expect(
			service.markPaidManually(2_000_000_000, REASON, fixture.staffId, NOW)
		).rejects.toMatchObject({ code: "NOT_FOUND" })
	})
})
