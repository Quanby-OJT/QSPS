import { and, eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	locations,
	payments,
	scheduleSlots,
	serviceCategories,
	services,
	settlementBatches,
	settlementLines,
	users,
} from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { NATIONWIDE_SCOPE } from "@/common/scope/scope-match"
import type * as EnvConfig from "@/config/env.config"
import { env } from "@/config/env.config"
import { SalesReportService } from "@/modules/v1/reports/sales-report.service"
import { bindDbBackedTests } from "@/testing/db-ready"

import { SettlementService } from "./settlement.service"

/**
 * RON-287 end to end against a real database: generate a demo settlement
 * file from demo payments, import it, and reconcile. Skips without Postgres.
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
jest.mock("@/config/env.config", () => {
	const actual = jest.requireActual<typeof EnvConfig>("@/config/env.config")
	return { ...actual, env: { ...actual.env, DEMO_MODE: true } }
})

const mutableEnv = env as unknown as { DEMO_MODE: boolean }

function must<T>(value: T | undefined | null): T {
	if (value === undefined || value === null) throw new Error("Expected a value")
	return value
}

describe("SettlementService (RON-287)", () => {
	const marker = `ron287-${process.pid}`
	const DAY = "2001-03-15"
	const PROVIDER = "demo-gcash"
	// 10:00 in Manila on DAY.
	const RECEIVED = new Date("2001-03-15T02:00:00.000Z")

	const dbTests = bindDbBackedTests({
		label: "ron287",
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
			"settlement_batches",
			"settlement_lines",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const actor = `${marker}-admin`
	const fixture = { locationId: 0, categoryId: 0, serviceId: 0 }
	const created = {
		bookingIds: [] as number[],
		slotIds: [] as number[],
		paymentIds: [] as number[],
	}
	const audit = { record: jest.fn().mockResolvedValue(undefined) }
	let service: SettlementService
	let counter = 0

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return
		await db
			.insert(users)
			.values({ id: actor, name: "Settlement Admin", email: `${actor}@example.test` })
		const [location] = await db
			.insert(locations)
			.values({
				code: `S${process.pid}`,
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

	beforeEach(async () => {
		mutableEnv.DEMO_MODE = true
		audit.record.mockClear()
		service = new SettlementService(audit as unknown as AuditService)
		if (!dbTests.ready) return
		// Four paid demo GCash payments received on DAY.
		for (let index = 0; index < 4; index += 1) await paidDemoPayment(150000 + 1500 + index)
	})

	afterEach(async () => {
		if (!dbTests.ready) return
		const batchIds = (
			await db
				.select({ id: settlementBatches.id })
				.from(settlementBatches)
				.where(
					and(
						eq(settlementBatches.providerCode, PROVIDER),
						eq(settlementBatches.settlementDate, DAY)
					)
				)
		).map(row => row.id)
		if (batchIds.length) {
			await db.delete(settlementLines).where(inArray(settlementLines.batchId, batchIds))
			await db.delete(settlementBatches).where(inArray(settlementBatches.id, batchIds))
		}
		if (created.paymentIds.length) {
			await db.delete(payments).where(inArray(payments.id, created.paymentIds))
		}
		if (created.bookingIds.length) {
			await db.delete(bookingItems).where(inArray(bookingItems.bookingId, created.bookingIds))
			await db.delete(bookings).where(inArray(bookings.id, created.bookingIds))
		}
		if (created.slotIds.length) {
			await db.delete(scheduleSlots).where(inArray(scheduleSlots.id, created.slotIds))
		}
		created.paymentIds = []
		created.bookingIds = []
		created.slotIds = []
	})

	afterAll(async () => {
		mutableEnv.DEMO_MODE = true
		if (dbTests.ready) {
			await db.delete(services).where(eq(services.id, fixture.serviceId))
			await db.delete(serviceCategories).where(eq(serviceCategories.id, fixture.categoryId))
			await db.delete(locations).where(eq(locations.id, fixture.locationId))
			await db.delete(users).where(eq(users.id, actor))
		}
		if (dbTests.connected) await db.$client.end()
	})

	/** A paid booking, paid through demo GCash on DAY. */
	async function paidDemoPayment(amountCentavos: number) {
		const n = counter++
		const startsAt = new Date(RECEIVED.getTime() + 5 * 24 * 3_600_000 + n * 1000)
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
		const suffix = `${process.pid % 1000}${n}`.padStart(6, "0").slice(-6)
		const [booking] = await db
			.insert(bookings)
			.values({
				referenceNumber: `QSPS-010315-${suffix}`,
				clientId: actor,
				status: "paid",
				kind: "regular",
				totalCentavos: 150000,
				createdBy: actor,
				createdAt: RECEIVED,
				updatedAt: RECEIVED,
			})
			.returning({ id: bookings.id })
		const bookingId = must(booking).id
		created.bookingIds.push(bookingId)
		await db.insert(bookingItems).values({
			bookingId,
			serviceId: fixture.serviceId,
			scheduleSlotId: must(slot).id,
			locationId: fixture.locationId,
			feeCentavos: 150000,
			status: "booked",
		})
		const [payment] = await db
			.insert(payments)
			.values({
				bookingId,
				channelCode: "gcash",
				providerCode: PROVIDER,
				providerReference: `GC-010315-${suffix}AB`.slice(0, 18),
				amountCentavos,
				convenienceFeeCentavos: amountCentavos - 150000,
				status: "succeeded",
				isSimulated: true,
				createdAt: RECEIVED,
				updatedAt: RECEIVED,
			})
			.returning({ id: payments.id })
		created.paymentIds.push(must(payment).id)
	}

	const generate = (mismatches = { amount: 0, missing: 0, unknown: 0, duplicate: 0 }) =>
		service.generateDemo({ providerCode: PROVIDER, settlementDate: DAY, mismatches })

	itDb(
		"a clean file matches every line, with totals equal to the sales report (AC1, AC2)",
		async () => {
			const file = await generate()
			expect(file.paymentCount).toBe(4)

			const batch = await service.import(
				{ parserCode: "demo-csv", fileName: file.fileName, content: file.content },
				actor
			)

			expect(batch).toMatchObject({
				providerCode: PROVIDER,
				settlementDate: DAY,
				lineCount: 4,
				matchedCount: 4,
				mismatchCount: 0,
				openCount: 0,
				isSimulated: true,
			})
			expect(batch.lines.every(line => line.status === "matched" && line.isSimulated)).toBe(true)
			expect(batch.settledTotalCentavos).toBe(batch.expectedTotalCentavos)

			const sales = await new SalesReportService().run(
				{
					dateFrom: DAY,
					dateTo: DAY,
					collectionsPage: 1,
					adjustmentsPage: 1,
					channel: "gcash",
					simulated: "only",
				},
				NATIONWIDE_SCOPE
			)
			expect(sales.collected.count).toBe(4)
			expect(batch.settledTotalCentavos).toBe(sales.collected.totalCentavos)

			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "payments",
					action: "settlement.import",
					actorId: actor,
					targetType: "settlement_batch",
					targetId: String(batch.id),
				}),
				expect.anything()
			)
		}
	)

	itDb("refuses the same file twice", async () => {
		const file = await generate()
		const input = {
			parserCode: "demo-csv" as const,
			fileName: file.fileName,
			content: file.content,
		}
		await service.import(input, actor)
		await expect(service.import(input, actor)).rejects.toMatchObject({ code: "CONFLICT" })
	})

	itDb(
		"flags each injected mismatch, and an authorised user resolves it, audited (AC3)",
		async () => {
			const file = await generate({ amount: 1, missing: 1, unknown: 1, duplicate: 1 })
			const batch = await service.import(
				{ parserCode: "demo-csv", fileName: file.fileName, content: file.content },
				actor
			)
			const statuses = batch.lines.map(line => line.status).sort()
			expect(statuses).toEqual([
				"amount_mismatch",
				"duplicate",
				"matched",
				"matched",
				"missing_in_file",
				"unknown_reference",
			])
			expect(batch).toMatchObject({ matchedCount: 2, mismatchCount: 4, openCount: 4 })
			const unknown = must(batch.lines.find(line => line.status === "unknown_reference"))
			expect(unknown).toMatchObject({ paymentId: null, channelCode: expect.any(String) })

			const wrong = must(batch.lines.find(line => line.status === "amount_mismatch"))
			expect(wrong.settledAmountCentavos).toBe(must(wrong.expectedAmountCentavos) + 100)
			audit.record.mockClear()
			const resolved = await service.resolveLine(
				{
					lineId: wrong.id,
					resolution: "provider_corrected",
					note: "GCash re-sent the right amount",
				},
				actor
			)
			expect(resolved).toMatchObject({
				resolution: "provider_corrected",
				resolutionNote: "GCash re-sent the right amount",
			})
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "settlement.line.resolve",
					actorId: actor,
					targetType: "settlement_line",
					targetId: String(wrong.id),
					newValue: expect.objectContaining({ resolution: "provider_corrected" }),
				}),
				expect.anything()
			)
			expect((await service.get(batch.id)).openCount).toBe(3)

			await expect(
				service.resolveLine({ lineId: wrong.id, resolution: "accepted", note: "again" }, actor)
			).rejects.toMatchObject({ code: "CONFLICT" })
			const matched = must(batch.lines.find(line => line.status === "matched"))
			await expect(
				service.resolveLine({ lineId: matched.id, resolution: "accepted", note: "nothing" }, actor)
			).rejects.toMatchObject({ code: "CONFLICT" })
		}
	)

	itDb(
		"reports expected against settled per day and channel, from the newest file (AC4)",
		async () => {
			const before = await service.report({ dateFrom: DAY, dateTo: DAY })
			const unsettled = must(
				before.rows.find(row => row.providerCode === PROVIDER && row.channelCode === "gcash")
			)
			expect(unsettled).toMatchObject({
				date: DAY,
				expectedCount: 4,
				settledCount: null,
				settledTotalCentavos: null,
				differenceCentavos: null,
				isSimulated: true,
			})

			const clean = await generate()
			await service.import(
				{ parserCode: "demo-csv", fileName: clean.fileName, content: clean.content },
				actor
			)
			const afterClean = must(
				(await service.report({ dateFrom: DAY, dateTo: DAY })).rows.find(
					row => row.providerCode === PROVIDER && row.channelCode === "gcash"
				)
			)
			expect(afterClean).toMatchObject({
				settledCount: 4,
				settledTotalCentavos: unsettled.expectedTotalCentavos,
				differenceCentavos: 0,
				mismatchCount: 0,
			})

			const short = await generate({ amount: 0, missing: 1, unknown: 0, duplicate: 0 })
			await service.import(
				{ parserCode: "demo-csv", fileName: "corrected.csv", content: short.content },
				actor
			)
			const afterShort = must(
				(await service.report({ dateFrom: DAY, dateTo: DAY })).rows.find(
					row => row.providerCode === PROVIDER && row.channelCode === "gcash"
				)
			)
			expect(afterShort.settledCount).toBe(3)
			expect(afterShort.differenceCentavos).toBeLessThan(0)
			expect(afterShort).toMatchObject({ mismatchCount: 1, openCount: 1 })
			expect(
				(await service.list({ providerCode: PROVIDER, dateFrom: DAY, dateTo: DAY })).batches
			).toHaveLength(2)
		}
	)

	itDb("the generator and demo files are refused with demo mode off (AC5)", async () => {
		const file = await generate()
		mutableEnv.DEMO_MODE = false
		await expect(generate()).rejects.toMatchObject({ code: "NOT_FOUND" })
		await expect(
			service.import(
				{ parserCode: "demo-csv", fileName: file.fileName, content: file.content },
				actor
			)
		).rejects.toMatchObject({ code: "BAD_REQUEST" })
	})

	itDb("refuses a demo file for a real provider, and a malformed file", async () => {
		await expect(
			service.import(
				{
					parserCode: "demo-csv",
					fileName: "real.csv",
					content:
						"# qsps-demo-settlement v1\n# provider=gcash\n# date=2001-03-15\ntransaction_number,amount_centavos\n",
				},
				actor
			)
		).rejects.toMatchObject({ code: "BAD_REQUEST" })
		await expect(
			service.import({ parserCode: "demo-csv", fileName: "bad.csv", content: "hello" }, actor)
		).rejects.toMatchObject({ code: "BAD_REQUEST" })
		await expect(generate().then(() => service.get(2_000_000_000))).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
	})
})
