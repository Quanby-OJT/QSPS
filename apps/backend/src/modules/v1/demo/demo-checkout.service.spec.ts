import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	locations,
	notifications,
	paymentEvents,
	payments,
	receipts,
	refundRequests,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { ExportService } from "@/common/export/export.service"
import type { PolicyService } from "@/common/policy/policy.service"
import { NATIONWIDE_SCOPE } from "@/common/scope/scope-match"
import type { ScopeService } from "@/common/scope/scope.service"
import type * as EnvConfig from "@/config/env.config"
import { env } from "@/config/env.config"
import { BookingService } from "@/modules/v1/bookings/bookings.service"
import { CashierService } from "@/modules/v1/payments/cashier.service"
import type { PaymentChannelService } from "@/modules/v1/payments/payment-channels.service"
import { PaymentExceptionsService } from "@/modules/v1/payments/payment-exceptions.service"
import { PaymentService } from "@/modules/v1/payments/payments.service"
import type {
	PaymentProvider,
	SimulatedOutcome,
} from "@/modules/v1/payments/providers/payment-provider"
import {
	buildPaymentProviders,
	PaymentProviderRegistry,
} from "@/modules/v1/payments/providers/provider-registry"
import type { ReceiptService } from "@/modules/v1/payments/receipts.service"
import { RefundRequestService } from "@/modules/v1/payments/refund-requests.service"
import { ReportsService } from "@/modules/v1/reports/reports.service"
import { SalesReportService } from "@/modules/v1/reports/sales-report.service"
import { bindDbBackedTests } from "@/testing/db-ready"

import { DemoCheckoutService } from "./demo-checkout.service"

/**
 * RON-285 / RON-286 end to end against a real database: a client pays a
 * booking through each demo gateway, the mock checkout's outcome becomes a
 * signed notification, and the same transaction number shows up everywhere.
 * Skips when no Postgres is reachable or the tables are missing.
 */
// ESM-only packages Jest cannot load (oRPC, @repo/contracts runtime, policies).
jest.mock("@/common/change-approval/change-approval.service", () => ({
	ChangeApprovalService: jest.fn(),
}))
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
jest.mock("@/common/policy/policy.service", () => ({ PolicyService: jest.fn() }))
jest.mock("@/common/scope/scope.service", () => ({ ScopeService: jest.fn() }))
jest.mock("@/common/export/export.service", () => ({ ExportService: jest.fn() }))
// The real, validated env, with DEMO_MODE switchable per test.
jest.mock("@/config/env.config", () => {
	const actual = jest.requireActual<typeof EnvConfig>("@/config/env.config")
	return { ...actual, env: { ...actual.env, DEMO_MODE: true } }
})

const mutableEnv = env as unknown as { DEMO_MODE: boolean }

function must<T>(value: T | undefined | null): T {
	if (value === undefined || value === null) throw new Error("Expected a value")
	return value
}

describe("Demo gateways end to end (RON-285, RON-286)", () => {
	const marker = `ron285-${process.pid}`
	const NOW = new Date("2001-02-10T02:00:00.000Z")
	const days = (count: number) => new Date(NOW.getTime() + count * 24 * 60 * 60 * 1000)

	const dbTests = bindDbBackedTests({
		label: "ron285",
		relations: [
			"users",
			"locations",
			"service_categories",
			"services",
			"schedule_slots",
			"bookings",
			"booking_items",
			"payments",
			"payment_events",
			"receipts",
			"refund_requests",
			"notifications",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const ids = {
		client: `${marker}-client`,
		cashier: `${marker}-cashier`,
		approver: `${marker}-approver`,
	}
	const fixture = { locationId: 0, categoryId: 0, serviceId: 0 }
	const created = { bookingIds: [] as number[], slotIds: [] as number[] }
	let counter = 0

	let registry: PaymentProviderRegistry
	let paymentService: PaymentService
	let checkout: DemoCheckoutService
	let policy: Record<string, unknown>
	let bookingService: BookingService
	const audit = { record: jest.fn().mockResolvedValue(undefined) }

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return
		await db.insert(users).values([
			{ id: ids.client, name: "Demo Client", email: `${marker}-client@example.test` },
			{ id: ids.cashier, name: "Demo Cashier", email: `${marker}-cashier@example.test` },
			{ id: ids.approver, name: "Demo Approver", email: `${marker}-approver@example.test` },
		])
		const [location] = await db
			.insert(locations)
			.values({
				code: `D${process.pid}`,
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
		mutableEnv.DEMO_MODE = true
		audit.record.mockClear()
		policy = { "payment.refund_window_days": 30, "payment.forfeit_on_no_show": true }
		const policies = {
			get: jest.fn((key: string) => Promise.resolve(policy[key])),
		} as unknown as PolicyService
		const auditService = audit as unknown as AuditService
		bookingService = new BookingService(auditService, policies)
		registry = new PaymentProviderRegistry(buildPaymentProviders({ warn: jest.fn() }))
		// Channel rows are seeded data; routing is stubbed so the test never edits them.
		const channels = {
			findUsable: jest.fn(async (code: string) => {
				const provider = must(registry.findOnline(`demo-${code === "linkbiz" ? "linkbiz" : code}`))
				return {
					channel: {
						code,
						name: provider.display?.brandName ?? code,
						providerCode: provider.code,
						convenienceFeeCentavos: 1500,
						convenienceFeeBps: 0,
						isEnabled: true,
						createdAt: NOW,
						updatedAt: NOW,
					},
					provider,
				}
			}),
		} as unknown as PaymentChannelService
		paymentService = new PaymentService(auditService, bookingService, registry, channels)
		checkout = new DemoCheckoutService(registry, paymentService)
	})

	afterEach(async () => {
		if (!dbTests.ready) return
		await db.delete(notifications).where(eq(notifications.userId, ids.client))
		if (created.bookingIds.length) {
			const paymentIds = (
				await db
					.select({ id: payments.id })
					.from(payments)
					.where(inArray(payments.bookingId, created.bookingIds))
			).map(row => row.id)
			if (paymentIds.length) {
				await db.delete(paymentEvents).where(inArray(paymentEvents.paymentId, paymentIds))
				await db.delete(receipts).where(inArray(receipts.paymentId, paymentIds))
			}
			await db.delete(refundRequests).where(inArray(refundRequests.bookingId, created.bookingIds))
			await db.delete(payments).where(inArray(payments.bookingId, created.bookingIds))
			await db.delete(bookingItems).where(inArray(bookingItems.bookingId, created.bookingIds))
			await db.delete(bookings).where(inArray(bookings.id, created.bookingIds))
		}
		if (created.slotIds.length) {
			await db.delete(scheduleSlots).where(inArray(scheduleSlots.id, created.slotIds))
		}
		created.bookingIds = []
		created.slotIds = []
	})

	afterAll(async () => {
		mutableEnv.DEMO_MODE = true
		if (dbTests.ready) {
			await db.delete(services).where(eq(services.id, fixture.serviceId))
			await db.delete(serviceCategories).where(eq(serviceCategories.id, fixture.categoryId))
			await db.delete(locations).where(eq(locations.id, fixture.locationId))
			await db.delete(users).where(inArray(users.id, Object.values(ids)))
		}
		if (dbTests.connected) await db.$client.end()
	})

	/** A booking waiting for payment, with one item in its own slot. */
	async function unpaidBooking() {
		const startsAt = new Date(days(5).getTime() + counter * 1000)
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
		const referenceNumber = `QSPS-010210-${suffix}`
		const [booking] = await db
			.insert(bookings)
			.values({
				referenceNumber,
				clientId: ids.client,
				status: "pending_payment",
				kind: "regular",
				totalCentavos: 150000,
				createdBy: ids.client,
				createdAt: NOW,
				updatedAt: NOW,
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
		return { bookingId, referenceNumber }
	}

	/** Pay a new booking with a channel and open the mock checkout link. */
	async function startPayment(channelCode = "gcash") {
		const booking = await unpaidBooking()
		const result = await paymentService.create(
			{ bookingId: booking.bookingId, channelCode },
			ids.client,
			NOW
		)
		const url = new URL(result.checkoutUrl)
		const [, , providerCode, transactionNumber] = url.pathname.split("/")
		const link = {
			providerCode: must(providerCode),
			transactionNumber: must(transactionNumber),
			return: must(url.searchParams.get("return")),
			sig: must(url.searchParams.get("sig")),
		}
		return { ...booking, paymentId: result.paymentId, link, checkoutUrl: url }
	}

	const finish = (
		link: Awaited<ReturnType<typeof startPayment>>["link"],
		outcome: SimulatedOutcome
	) => checkout.complete({ ...link, outcome }, NOW)

	async function bookingStatus(bookingId: number) {
		const [row] = await db
			.select({ status: bookings.status })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
		return must(row).status
	}

	itDb(
		"pays a booking through demo GCash: signed webhook, Paid, receipt, same number everywhere",
		async () => {
			const paid = await startPayment("gcash")

			expect(paid.checkoutUrl.pathname).toMatch(
				/^\/demo-checkout\/demo-gcash\/GC-\d{6}-[0-9A-Z]{8}$/
			)
			await expect(checkout.get(paid.link)).resolves.toMatchObject({
				brand: "gcash",
				brandName: "GCash",
				amountCentavos: 151500,
				referenceNumber: paid.referenceNumber,
				status: "pending",
				isSimulated: true,
			})

			const result = await finish(paid.link, "success")
			expect(result).toEqual({
				outcome: "success",
				status: "succeeded",
				redirectUrl: paid.link.return,
			})
			expect(await bookingStatus(paid.bookingId)).toBe("paid")

			const txn = paid.link.transactionNumber
			// Return page.
			const status = await paymentService.getStatus(paid.paymentId, ids.client)
			expect(status).toMatchObject({
				transactionNumber: txn,
				isSimulated: true,
				status: "succeeded",
			})
			expect(status.receiptNumber).toEqual(expect.any(String))
			// Payment row flagged, receipt issued exactly as for any confirmed payment (AC6).
			const [payment] = await db.select().from(payments).where(eq(payments.id, paid.paymentId))
			expect(must(payment)).toMatchObject({
				providerCode: "demo-gcash",
				providerReference: txn,
				isSimulated: true,
			})
			const issued = await db.select().from(receipts).where(eq(receipts.paymentId, paid.paymentId))
			expect(issued).toHaveLength(1)
			// Cashier search finds it by the transaction number and shows it.
			const cashier = new CashierService(
				audit as unknown as AuditService,
				paymentService,
				{} as ReceiptService
			)
			const found = await cashier.search(txn, ids.cashier, NATIONWIDE_SCOPE)
			expect(found.bookings[0]?.paidPayment).toMatchObject({
				transactionNumber: txn,
				isSimulated: true,
			})
			// Transaction monitor row.
			const reports = new ReportsService(
				{} as ScopeService,
				{} as ExportService,
				audit as unknown as AuditService
			)
			const monitor = await reports.listTransactions(
				{ search: txn, page: 1, pageSize: 25 },
				NATIONWIDE_SCOPE
			)
			expect(monitor.rows[0]).toMatchObject({
				latestTransactionNumber: txn,
				latestIsSimulated: true,
			})
			// Sales report row, and it can be excluded (RON-290 AC3).
			const sales = new SalesReportService()
			const day = {
				dateFrom: "2001-02-10",
				dateTo: "2001-02-10",
				collectionsPage: 1,
				adjustmentsPage: 1,
			}
			const report = await sales.run(day, NATIONWIDE_SCOPE)
			expect(report.collections.find(row => row.paymentId === paid.paymentId)).toMatchObject({
				transactionNumber: txn,
				isSimulated: true,
			})
			const excluded = await sales.run({ ...day, simulated: "exclude" }, NATIONWIDE_SCOPE)
			expect(excluded.collections.some(row => row.paymentId === paid.paymentId)).toBe(false)
		}
	)

	itDb("does not double-post a duplicate webhook (AC7)", async () => {
		const paid = await startPayment("maya")

		await finish(paid.link, "success")
		await expect(finish(paid.link, "success")).resolves.toMatchObject({ status: "succeeded" })

		const events = await db
			.select()
			.from(paymentEvents)
			.where(eq(paymentEvents.paymentId, paid.paymentId))
		expect(events).toHaveLength(1)
		expect(
			await db.select().from(receipts).where(eq(receipts.paymentId, paid.paymentId))
		).toHaveLength(1)
		expect(paid.link.transactionNumber).toMatch(/^MY-/)
	})

	itDb(
		"rejects a webhook with a bad signature and a checkout link with a wrong signature (AC2)",
		async () => {
			const paid = await startPayment("card")
			const provider = must(registry.find("demo-card")) as PaymentProvider
			const signed = must(provider.simulator).notificationFor({
				providerReference: paid.link.transactionNumber,
				outcome: "success",
				amountCentavos: 151500,
			})

			const outcome = await paymentService.handleNotification(
				"demo-card",
				{ ...signed, headers: { "x-demo-signature": "0".repeat(64) } },
				NOW
			)
			expect(outcome).toBe("invalid_signature")
			expect(await bookingStatus(paid.bookingId)).toBe("pending_payment")

			await expect(checkout.get({ ...paid.link, sig: "f".repeat(64) })).rejects.toMatchObject({
				code: "NOT_FOUND",
			})
			await expect(
				checkout.complete({
					...paid.link,
					return: "https://evil.example.test/",
					outcome: "success",
				})
			).rejects.toMatchObject({ code: "NOT_FOUND" })
		}
	)

	it.each<[SimulatedOutcome, string]>([
		["failure", "failed"],
		["cancel", "failed"],
		["timeout", "expired"],
	])("leaves the booking unpaid on %s (AC4)", async (outcome, paymentStatus) => {
		if (!dbTests.ready) return
		const paid = await startPayment("gcash")

		await expect(finish(paid.link, outcome)).resolves.toMatchObject({ status: paymentStatus })
		expect(await bookingStatus(paid.bookingId)).toBe("pending_payment")
	})

	itDb("lists a timed-out demo payment as a payment exception (AC4)", async () => {
		const paid = await startPayment("gcash")
		await finish(paid.link, "timeout")

		const exceptions = new PaymentExceptionsService(
			audit as unknown as AuditService,
			paymentService
		)
		const list = await exceptions.list(NATIONWIDE_SCOPE, days(1))

		expect(list.timeouts.find(row => row.paymentId === paid.paymentId)).toMatchObject({
			transactionNumber: paid.link.transactionNumber,
			isSimulated: true,
			bookingStatus: "pending_payment",
		})
	})

	itDb("lets the client retry after a failure with a new transaction number", async () => {
		const paid = await startPayment("gcash")
		await finish(paid.link, "failure")

		const retry = await paymentService.create(
			{ bookingId: paid.bookingId, channelCode: "gcash" },
			ids.client,
			NOW
		)
		const [, , , transactionNumber] = new URL(retry.checkoutUrl).pathname.split("/")
		expect(transactionNumber).not.toBe(paid.link.transactionNumber)
	})

	itDb("refunds a paid demo payment through the existing refund request flow (AC5)", async () => {
		const paid = await startPayment("gcash")
		await finish(paid.link, "success")

		const refunds = new RefundRequestService(
			audit as unknown as AuditService,
			bookingService,
			paymentService,
			{ get: (key: string) => Promise.resolve(policy[key]) } as unknown as PolicyService
		)
		const request = await refunds.file(
			{ referenceNumber: paid.referenceNumber, kind: "refund", reason: "Demo refund" },
			ids.cashier,
			undefined,
			NOW
		)
		await refunds.decide({ id: request.id, decision: "approve" }, ids.approver, undefined, NOW)
		await refunds.settle(
			{ id: request.id, settlementReference: "DEMO-REF-1" },
			ids.approver,
			undefined,
			NOW
		)

		const [payment] = await db
			.select({ status: payments.status })
			.from(payments)
			.where(eq(payments.id, paid.paymentId))
		expect(must(payment).status).toBe("refunded")
	})

	itDb("pays through demo Landbank Link.Biz with an LB number (RON-286 AC2)", async () => {
		const paid = await startPayment("linkbiz")

		expect(paid.link.providerCode).toBe("demo-linkbiz")
		expect(paid.link.transactionNumber).toMatch(/^LB-\d{6}-[0-9A-Z]{8}$/)
		await finish(paid.link, "success")
		expect(await bookingStatus(paid.bookingId)).toBe("paid")
		await expect(paymentService.getStatus(paid.paymentId, ids.client)).resolves.toMatchObject({
			transactionNumber: paid.link.transactionNumber,
		})
	})

	itDb(
		"answers 404 for every mock checkout call while DEMO_MODE is off (RON-290 AC1)",
		async () => {
			const paid = await startPayment("gcash")
			mutableEnv.DEMO_MODE = false

			await expect(checkout.get(paid.link)).rejects.toMatchObject({ code: "NOT_FOUND" })
			await expect(finish(paid.link, "success")).rejects.toMatchObject({ code: "NOT_FOUND" })
			expect(await bookingStatus(paid.bookingId)).toBe("pending_payment")
		}
	)
})
