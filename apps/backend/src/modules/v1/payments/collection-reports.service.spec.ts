import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	collectionReports,
	deposits,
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
import type { ExportService } from "@/common/export/export.service"
import type { ResolvedScope } from "@/common/scope/scope-match"
import type { FileStorage, StoredFile } from "@/common/storage/file-storage"
import { bindDbBackedTests } from "@/testing/db-ready"

import { CollectionReportService } from "./collection-reports.service"

/**
 * Closing a day's collections and recording deposits (PAY-10) against a real
 * database: the locking of Payments into a report, the totals and the
 * verify rules. Storage and export are stubbed. Runs at a clock in 2001 on
 * this file's own rows; skips when no Postgres is reachable, like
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
jest.mock("@/common/export/export.service", () => ({ ExportService: jest.fn() }))

function must<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Expected a row")
	return value
}

/** A FileStorage in memory. */
function memoryStorage(): FileStorage & { files: Map<string, Uint8Array> } {
	const files = new Map<string, Uint8Array>()
	return {
		files,
		put: (key, body) => {
			files.set(key, body)
			return Promise.resolve()
		},
		exists: key => Promise.resolve(files.has(key)),
		read: key => Promise.resolve(files.get(key) ?? null),
		copy: (from, to) => {
			const body = files.get(from)
			if (!body) return Promise.reject(new Error("missing"))
			files.set(to, body)
			return Promise.resolve()
		},
		delete: key => {
			files.delete(key)
			return Promise.resolve()
		},
		list: () => Promise.resolve([] as StoredFile[]),
	}
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

describe("CollectionReportService (PAY-10)", () => {
	const marker = `pay10-${process.pid}`
	// Tuesday 6 March 2001, noon in Manila.
	const NOW = new Date("2001-03-06T04:00:00.000Z")
	const TODAY = "2001-03-06"

	const dbTests = bindDbBackedTests({
		label: "pay10",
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
			"collection_reports",
			"deposits",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const ids = {
		client: `${marker}-client`,
		officer: `${marker}-officer`,
		supervisor: `${marker}-supervisor`,
	}
	const fixture = { locationId: 0, otherLocationId: 0, categoryId: 0, serviceId: 0, slotId: 0 }
	const created = { bookingIds: [] as number[] }
	let counter = 0

	let audit: { record: jest.Mock }
	let storage: ReturnType<typeof memoryStorage>
	let service: CollectionReportService

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return
		await db.insert(users).values([
			{ id: ids.client, name: "PAY-10 client", email: `${marker}-client@example.test` },
			{ id: ids.officer, name: "PAY-10 officer", email: `${marker}-officer@example.test` },
			{ id: ids.supervisor, name: "PAY-10 supervisor", email: `${marker}-supervisor@example.test` },
		])
		const [location, other] = await db
			.insert(locations)
			.values([
				{ code: `C${process.pid}`, name: `${marker} office`, address: "Test", region: "Test" },
				{ code: `D${process.pid}`, name: `${marker} other`, address: "Test", region: "Test" },
			])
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
		const startsAt = new Date("2001-03-20T01:00:00.000Z")
		const [slot] = await db
			.insert(scheduleSlots)
			.values({
				serviceId: must(svc).id,
				locationId: must(location).id,
				startsAt,
				endsAt: new Date(startsAt.getTime() + 3_600_000),
				capacity: 50,
			})
			.returning({ id: scheduleSlots.id })
		fixture.locationId = must(location).id
		fixture.otherLocationId = must(other).id
		fixture.categoryId = must(category).id
		fixture.serviceId = must(svc).id
		fixture.slotId = must(slot).id
	})

	beforeEach(() => {
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		storage = memoryStorage()
		service = new CollectionReportService(
			audit as unknown as AuditService,
			{} as ExportService,
			storage
		)
	})

	afterEach(async () => {
		if (!dbTests.ready || created.bookingIds.length === 0) return
		const paymentRows = await db
			.select({ id: payments.id, reportId: payments.collectionReportId })
			.from(payments)
			.where(inArray(payments.bookingId, created.bookingIds))
		const reportIds = [...new Set(paymentRows.map(row => row.reportId).filter(id => id !== null))]
		await db.delete(receipts).where(
			inArray(
				receipts.paymentId,
				paymentRows.map(row => row.id)
			)
		)
		await db.delete(payments).where(inArray(payments.bookingId, created.bookingIds))
		if (reportIds.length) {
			await db.delete(deposits).where(inArray(deposits.collectionReportId, reportIds))
			await db.delete(collectionReports).where(inArray(collectionReports.id, reportIds))
		}
		await db.delete(bookingItems).where(inArray(bookingItems.bookingId, created.bookingIds))
		await db.delete(bookings).where(inArray(bookings.id, created.bookingIds))
		created.bookingIds = []
	})

	afterAll(async () => {
		if (dbTests.ready) {
			await db.delete(scheduleSlots).where(eq(scheduleSlots.id, fixture.slotId))
			await db.delete(services).where(eq(services.id, fixture.serviceId))
			await db.delete(serviceCategories).where(eq(serviceCategories.id, fixture.categoryId))
			await db
				.delete(locations)
				.where(inArray(locations.id, [fixture.locationId, fixture.otherLocationId]))
			await db.delete(users).where(inArray(users.id, Object.values(ids)))
		}
		if (dbTests.connected) await db.$client.end()
	})

	/** A paid booking with an onsite payment the officer collected at `issuedAt`. */
	async function collected(
		issuedAt: Date,
		tenderType: "cash" | "card" | "check",
		amountCentavos = 150000
	) {
		const n = counter++
		const [booking] = await db
			.insert(bookings)
			.values({
				referenceNumber: `QSPS-010306-${`${process.pid % 1000}${n}`.padStart(6, "0").slice(-6)}`,
				clientId: ids.client,
				status: "paid",
				kind: "regular",
				totalCentavos: amountCentavos,
				createdBy: ids.client,
			})
			.returning({ id: bookings.id })
		const bookingId = must(booking).id
		created.bookingIds.push(bookingId)
		await db.insert(bookingItems).values({
			bookingId,
			serviceId: fixture.serviceId,
			scheduleSlotId: fixture.slotId,
			locationId: fixture.locationId,
			feeCentavos: amountCentavos,
			status: "booked",
		})
		const [payment] = await db
			.insert(payments)
			.values({
				bookingId,
				channelCode: "onsite",
				providerCode: "onsite",
				providerReference: `${marker}-${n}`,
				amountCentavos,
				status: "succeeded",
				collectedBy: ids.officer,
				tenderType,
				createdAt: issuedAt,
				updatedAt: issuedAt,
			})
			.returning({ id: payments.id })
		await db.insert(receipts).values({
			paymentId: must(payment).id,
			receiptNumber: `R-${marker}-${String(n).padStart(4, "0")}`,
			verificationToken: `${marker}-token-${n}`,
			clientName: "PAY-10 client",
			channelName: "Onsite",
			serviceLines: [],
			issuedAt,
		})
		return must(payment).id
	}

	const close = (businessDate = TODAY) =>
		service.close({ businessDate, locationId: fixture.locationId }, ids.officer, undefined, NOW)

	async function recordDeposit(reportId: number, amountCentavos: number) {
		const slipKey = `deposit-slips/${ids.officer}/00000000-0000-4000-8000-${String(counter++).padStart(12, "0")}.png`
		await storage.put(slipKey, PNG, "image/png")
		return service.recordDeposit(
			{
				id: reportId,
				bank: "Landbank Bacolod",
				depositedOn: TODAY,
				reference: `DS-${counter}`,
				amountCentavos,
				slipKey,
			},
			ids.officer,
			NOW
		)
	}

	itDb("closes a day: receipts in sequence, totals by tender, payments locked", async () => {
		const first = await collected(new Date("2001-03-06T01:00:00.000Z"), "cash")
		const second = await collected(new Date("2001-03-06T02:00:00.000Z"), "card", 50000)

		const report = await close()

		expect(report).toMatchObject({
			status: "closed",
			businessDate: TODAY,
			receiptCount: 2,
			cashCentavos: 150000,
			cardCentavos: 50000,
			checkCentavos: 0,
			totalCentavos: 200000,
			depositedCentavos: 0,
			undepositedCentavos: 200000,
			collectedByYou: true,
		})
		expect(report.receipts.map(receipt => receipt.paymentId)).toEqual([first, second])
		const locked = await db
			.select({ reportId: payments.collectionReportId })
			.from(payments)
			.where(inArray(payments.id, [first, second]))
		expect(locked.every(row => row.reportId === report.id)).toBe(true)
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "collection_report.close", actorId: ids.officer }),
			expect.anything()
		)
		// Nothing left to close for that day.
		await expect(close()).rejects.toMatchObject({ code: "CONFLICT" })
	})

	itDb("refuses to close a day in the future", async () => {
		await expect(close("2001-03-07")).rejects.toMatchObject({ code: "BAD_REQUEST" })
	})

	itDb("records deposits and shows collected against deposited", async () => {
		await collected(new Date("2001-03-06T01:00:00.000Z"), "cash")
		const report = await close()

		const after = await recordDeposit(report.id, 100000)

		expect(after.deposits).toHaveLength(1)
		expect(after).toMatchObject({ depositedCentavos: 100000, undepositedCentavos: 50000 })
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "collection_report.deposit" }),
			expect.anything()
		)
	})

	itDb("refuses a slip the officer did not upload", async () => {
		await collected(new Date("2001-03-06T01:00:00.000Z"), "cash")
		const report = await close()

		await expect(
			service.recordDeposit(
				{
					id: report.id,
					bank: "Landbank",
					depositedOn: TODAY,
					reference: "X",
					amountCentavos: 1,
					slipKey: "deposit-slips/someone-else/00000000-0000-4000-8000-000000000000.png",
				},
				ids.officer,
				NOW
			)
		).rejects.toMatchObject({ code: "BAD_REQUEST" })
	})

	itDb("is verified by someone else, never by the collector, and only with deposits", async () => {
		await collected(new Date("2001-03-06T01:00:00.000Z"), "cash")
		const report = await close()

		await expect(service.verify(report.id, ids.supervisor, undefined, NOW)).rejects.toMatchObject({
			code: "CONFLICT",
		})
		await recordDeposit(report.id, 150000)

		await expect(service.verify(report.id, ids.officer, undefined, NOW)).rejects.toMatchObject({
			code: "FORBIDDEN",
		})
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "collection_report.verify",
				outcome: "denied",
				reason: "segregation_of_duties",
			})
		)

		const verified = await service.verify(report.id, ids.supervisor, undefined, NOW)
		expect(verified).toMatchObject({ status: "verified", verifiedByName: "PAY-10 supervisor" })
		await expect(recordDeposit(report.id, 1)).rejects.toMatchObject({ code: "CONFLICT" })
	})

	itDb("flags a day left open past the next working day as overdue", async () => {
		// Thursday 1 March: due by Friday 2 March, still open on Tuesday 6 March.
		await collected(new Date("2001-03-01T01:00:00.000Z"), "cash")
		await collected(new Date("2001-03-06T01:00:00.000Z"), "check", 20000)

		const { openDays } = await service.overview({}, undefined, NOW)
		const mine = openDays.filter(day => day.collectorId === ids.officer)

		expect(mine).toEqual([
			expect.objectContaining({ businessDate: "2001-03-01", overdue: true, cashCentavos: 150000 }),
			expect.objectContaining({ businessDate: TODAY, overdue: false, checkCentavos: 20000 }),
		])
	})

	itDb("answers 404 outside the supervisor's Scope and audits it", async () => {
		await collected(new Date("2001-03-06T01:00:00.000Z"), "cash")
		const report = await close()
		const elsewhere: ResolvedScope = {
			nationwide: false,
			entries: [{ serviceCategoryId: null, locationId: fixture.otherLocationId }],
		}

		await expect(service.report(report.id, ids.supervisor, elsewhere)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
		await expect(service.verify(report.id, ids.supervisor, elsewhere, NOW)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "scope.check", outcome: "denied" })
		)
		const { reports } = await service.overview({}, elsewhere, NOW)
		expect(reports.find(row => row.id === report.id)).toBeUndefined()
	})

	itDb("keeps officers to their own reports", async () => {
		await collected(new Date("2001-03-06T01:00:00.000Z"), "cash")
		const report = await close()

		await expect(service.myReport(report.id, ids.supervisor)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
	})
})
