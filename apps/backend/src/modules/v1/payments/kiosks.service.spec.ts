import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	kioskDevices,
	locations,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { bindDbBackedTests } from "@/testing/db-ready"

import { hashKioskToken, KioskService, newKioskToken } from "./kiosks.service"
import type { PaymentChannelService } from "./payment-channels.service"
import type { PaymentService } from "./payments.service"
import type { ReceiptService } from "./receipts.service"

/**
 * Self-service kiosks (PAY-9) against a real database: device tokens, the
 * Reference Number plus birth date proof and the unpaid-only rule. Payment
 * itself is PaymentService's (mocked here: the kiosk must call it for the
 * Booking's owner). Skips when no Postgres is reachable, like
 * booking-expiry.service.spec.ts.
 */
jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	},
}))
jest.mock("./payments.service", () => ({ PaymentService: jest.fn() }))
jest.mock("./payment-channels.service", () => ({ PaymentChannelService: jest.fn() }))
jest.mock("./receipts.service", () => ({ ReceiptService: jest.fn() }))

function must<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Expected a row")
	return value
}

describe("KioskService (PAY-9)", () => {
	const marker = `pay9-${process.pid}`
	const NOW = new Date("2001-02-01T00:00:00.000Z")

	const dbTests = bindDbBackedTests({
		label: "pay9",
		relations: [
			"users",
			"locations",
			"service_categories",
			"services",
			"schedule_slots",
			"bookings",
			"booking_items",
			"kiosk_devices",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const ids = { client: `${marker}-client`, admin: `${marker}-admin` }
	const fixture = { locationId: 0, categoryId: 0, serviceId: 0 }
	const created = { bookingIds: [] as number[], slotIds: [] as number[], kioskIds: [] as number[] }
	let counter = 0

	let audit: { record: jest.Mock }
	let paymentService: { create: jest.Mock; getStatus: jest.Mock }
	let channelService: { checkoutChannels: jest.Mock }
	let receiptService: { renderForOwner: jest.Mock }
	let service: KioskService

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return
		await db.insert(users).values([
			{
				id: ids.client,
				name: "Juan Dela Cruz",
				email: `${marker}-client@example.test`,
				birthDate: "1990-05-17",
			},
			{ id: ids.admin, name: "PAY-9 admin", email: `${marker}-admin@example.test` },
		])
		const [location] = await db
			.insert(locations)
			.values({
				code: `K${process.pid}`,
				name: `${marker} office`,
				address: "Test",
				region: "Test",
			})
			.returning({ id: locations.id })
		const [category] = await db
			.insert(serviceCategories)
			.values({ code: marker, name: marker })
			.returning({ id: serviceCategories.id })
		const [svc] = await db
			.insert(services)
			.values({
				serviceCategoryId: must(category).id,
				code: `${marker}-svc`.toUpperCase(),
				name: `${marker} service`,
				feeCentavos: 150000,
			})
			.returning({ id: services.id })
		fixture.locationId = must(location).id
		fixture.categoryId = must(category).id
		fixture.serviceId = must(svc).id
	})

	beforeEach(() => {
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		paymentService = {
			create: jest.fn().mockResolvedValue({
				paymentId: 41,
				status: "pending",
				amountCentavos: 151500,
				convenienceFeeCentavos: 1500,
				checkoutUrl: "http://localhost:3001/kiosk/return?paymentId=41",
			}),
			getStatus: jest.fn(),
		}
		channelService = {
			checkoutChannels: jest.fn().mockImplementation((bookingId: number) =>
				Promise.resolve({
					bookingId,
					subtotalCentavos: 150000,
					channels: [
						{ code: "gcash", name: "GCash", convenienceFeeCentavos: 1500, totalCentavos: 151500 },
					],
				})
			),
		}
		receiptService = { renderForOwner: jest.fn() }
		service = new KioskService(
			audit as unknown as AuditService,
			paymentService as unknown as PaymentService,
			channelService as unknown as PaymentChannelService,
			receiptService as unknown as ReceiptService
		)
	})

	afterEach(async () => {
		if (!dbTests.ready) return
		if (created.bookingIds.length) {
			await db.delete(bookingItems).where(inArray(bookingItems.bookingId, created.bookingIds))
			await db.delete(bookings).where(inArray(bookings.id, created.bookingIds))
		}
		if (created.slotIds.length) {
			await db.delete(scheduleSlots).where(inArray(scheduleSlots.id, created.slotIds))
		}
		if (created.kioskIds.length) {
			await db.delete(kioskDevices).where(inArray(kioskDevices.id, created.kioskIds))
		}
		created.bookingIds = []
		created.slotIds = []
		created.kioskIds = []
	})

	afterAll(async () => {
		if (dbTests.ready) {
			await db.delete(services).where(eq(services.id, fixture.serviceId))
			await db.delete(serviceCategories).where(eq(serviceCategories.id, fixture.categoryId))
			await db.delete(locations).where(eq(locations.id, fixture.locationId))
			await db.delete(users).where(inArray(users.id, Object.values(ids)))
		}
		if (dbTests.connected) await db.$client.end()
	})

	async function registerKiosk() {
		const result = await service.register(
			{ name: `${marker} kiosk`, locationId: fixture.locationId },
			ids.admin,
			NOW
		)
		created.kioskIds.push(result.kiosk.id)
		return result
	}

	async function booking(status: "pending_payment" | "paid" = "pending_payment") {
		const startsAt = new Date(NOW.getTime() + (counter + 1) * 3_600_000)
		const [slot] = await db
			.insert(scheduleSlots)
			.values({
				serviceId: fixture.serviceId,
				locationId: fixture.locationId,
				startsAt,
				endsAt: new Date(startsAt.getTime() + 3_600_000),
				capacity: 10,
				bookedCount: 1,
			})
			.returning({ id: scheduleSlots.id })
		created.slotIds.push(must(slot).id)
		const suffix = `${process.pid % 1000}${counter++}`.padStart(6, "0").slice(-6)
		const referenceNumber = `QSPS-010201-${suffix}`
		const [row] = await db
			.insert(bookings)
			.values({
				referenceNumber,
				clientId: ids.client,
				status,
				kind: "regular",
				totalCentavos: 150000,
				createdBy: ids.client,
			})
			.returning({ id: bookings.id })
		const bookingId = must(row).id
		created.bookingIds.push(bookingId)
		await db.insert(bookingItems).values({
			bookingId,
			serviceId: fixture.serviceId,
			scheduleSlotId: must(slot).id,
			locationId: fixture.locationId,
			feeCentavos: 150000,
		})
		return { bookingId, referenceNumber }
	}

	itDb("registers a kiosk: the token is returned once and only its hash is stored", async () => {
		const { kiosk, deviceToken } = await registerKiosk()

		expect(deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
		const [row] = await db.select().from(kioskDevices).where(eq(kioskDevices.id, kiosk.id))
		expect(must(row).tokenHash).toBe(hashKioskToken(deviceToken))
		expect(JSON.stringify(row)).not.toContain(deviceToken)
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "kiosk.register",
				newValue: expect.not.objectContaining({ deviceToken: expect.anything() }),
			}),
			expect.anything()
		)
		await expect(service.device(deviceToken, NOW)).resolves.toMatchObject({
			id: kiosk.id,
			locationName: `${marker} office`,
		})
	})

	itDb("refuses a device that is not registered, or was revoked, and audits it", async () => {
		await expect(service.device(newKioskToken(), NOW)).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		})
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "kiosk.access",
				outcome: "denied",
				reason: "not_registered",
			})
		)

		const { kiosk, deviceToken } = await registerKiosk()
		await service.revoke(kiosk.id, ids.admin, NOW)
		await expect(service.device(deviceToken, NOW)).rejects.toMatchObject({ code: "UNAUTHORIZED" })
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "kiosk.access", outcome: "denied", reason: "revoked" })
		)
	})

	itDb("shows the unpaid booking and its totals for the right birth date", async () => {
		const { deviceToken } = await registerKiosk()
		const { bookingId, referenceNumber } = await booking()

		const result = await service.lookup(
			{ deviceToken, referenceNumber, birthDate: "1990-05-17" },
			NOW
		)

		expect(result).toMatchObject({
			bookingId,
			referenceNumber,
			clientName: "J*** D*** C***",
			subtotalCentavos: 150000,
			channels: [expect.objectContaining({ code: "gcash", totalCentavos: 151500 })],
		})
		expect(result.items).toHaveLength(1)
		// The same checkout figures as online, asked for the Booking's owner.
		expect(channelService.checkoutChannels).toHaveBeenCalledWith(bookingId, ids.client)
	})

	itDb("answers the same 404 for a wrong birth date or a booking that is not unpaid", async () => {
		const { deviceToken } = await registerKiosk()
		const unpaid = await booking()
		const paid = await booking("paid")

		await expect(
			service.lookup(
				{ deviceToken, referenceNumber: unpaid.referenceNumber, birthDate: "1990-05-18" },
				NOW
			)
		).rejects.toMatchObject({ code: "NOT_FOUND" })
		await expect(
			service.lookup(
				{ deviceToken, referenceNumber: paid.referenceNumber, birthDate: "1990-05-17" },
				NOW
			)
		).rejects.toMatchObject({ code: "NOT_FOUND" })
		await expect(
			service.lookup(
				{ deviceToken, referenceNumber: "QSPS-010201-ZZZZZZ", birthDate: "1990-05-17" },
				NOW
			)
		).rejects.toMatchObject({ code: "NOT_FOUND" })

		const reasons = (audit.record.mock.calls as [{ action: string; reason?: string }][])
			.map(([entry]) => entry)
			.filter(entry => entry.action === "kiosk.lookup")
			.map(entry => entry.reason?.split(";")[0])
		expect(reasons).toEqual(["birth_date_mismatch", "not_unpaid", "not_found"])
	})

	itDb("pays through PaymentService for the Booking's owner, returning to the kiosk", async () => {
		const { kiosk, deviceToken } = await registerKiosk()
		const { bookingId, referenceNumber } = await booking()

		const result = await service.pay(
			{ deviceToken, referenceNumber, birthDate: "1990-05-17", channelCode: "gcash" },
			NOW
		)

		expect(result).toEqual({
			paymentId: 41,
			amountCentavos: 151500,
			checkoutUrl: "http://localhost:3001/kiosk/return?paymentId=41",
		})
		expect(paymentService.create).toHaveBeenCalledWith(
			{ bookingId, channelCode: "gcash" },
			ids.client,
			NOW,
			expect.objectContaining({ kioskDeviceId: kiosk.id, returnUrl: expect.any(Function) })
		)
		const options = paymentService.create.mock.calls[0]?.[3] as {
			returnUrl: (id: number) => string
		}
		expect(options.returnUrl(41)).toMatch(/\/kiosk\/return\?paymentId=41$/)
	})

	itDb("does not pay without a registered kiosk", async () => {
		const { referenceNumber } = await booking()

		await expect(
			service.pay(
				{
					deviceToken: newKioskToken(),
					referenceNumber,
					birthDate: "1990-05-17",
					channelCode: "gcash",
				},
				NOW
			)
		).rejects.toMatchObject({ code: "UNAUTHORIZED" })
		expect(paymentService.create).not.toHaveBeenCalled()
	})

	itDb("reads a payment's status only for the proven booking", async () => {
		const { deviceToken } = await registerKiosk()
		const mine = await booking()
		paymentService.getStatus.mockResolvedValue({
			paymentId: 41,
			bookingId: mine.bookingId + 1000,
			referenceNumber: mine.referenceNumber,
			status: "succeeded",
			bookingStatus: "paid",
			amountCentavos: 151500,
			receiptNumber: "QSPS-R-010201-000001",
		})

		await expect(
			service.status(
				{
					deviceToken,
					referenceNumber: mine.referenceNumber,
					birthDate: "1990-05-17",
					paymentId: 41,
				},
				NOW
			)
		).rejects.toMatchObject({ code: "NOT_FOUND" })
		expect(paymentService.getStatus).toHaveBeenCalledWith(41, ids.client)
	})
})
