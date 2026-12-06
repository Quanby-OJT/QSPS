import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	locations,
	notifications,
	payments,
	refundRequests,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { PolicyService } from "@/common/policy/policy.service"
import type { ResolvedScope } from "@/common/scope/scope-match"
import { BookingService } from "@/modules/v1/bookings/bookings.service"
import { bindDbBackedTests } from "@/testing/db-ready"

import type { PaymentChannelService } from "./payment-channels.service"
import { PaymentService } from "./payments.service"
import type { PaymentProviderRegistry } from "./providers/provider-registry"
import { RefundRequestService } from "./refund-requests.service"

/**
 * Refund and forfeiture requests (PAY-7) against a real database: the
 * Booking, Payment and slot rows, the row locks and the one-open-request
 * index can only be shown on Postgres. Everything runs at a clock in 2001 on
 * this file's own rows. Skips when no Postgres is reachable or the tables are
 * missing, like booking-expiry.service.spec.ts.
 */
// Real database, but not the real policy store or oRPC: both load ESM-only
// packages Jest cannot require. Policies are answered by a stub below.
// ADM-10: loads @repo/contracts' oRPC router, which Jest cannot load (ESM-only).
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
jest.mock("@/common/policy/policy.service", () => ({
	PolicyService: jest.fn(),
}))

function must<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Expected a row")
	return value
}

describe("RefundRequestService (PAY-7)", () => {
	const marker = `pay7-${process.pid}`
	const NOW = new Date("2001-01-10T00:00:00.000Z")
	const days = (count: number) => new Date(NOW.getTime() + count * 24 * 60 * 60 * 1000)

	const dbTests = bindDbBackedTests({
		label: "pay7",
		relations: [
			"users",
			"locations",
			"service_categories",
			"services",
			"schedule_slots",
			"bookings",
			"booking_items",
			"payments",
			"refund_requests",
			"notifications",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	const ids = {
		client: `${marker}-client`,
		otherClient: `${marker}-other`,
		cashier: `${marker}-cashier`,
		approver: `${marker}-approver`,
	}
	const fixture = { locationId: 0, otherLocationId: 0, categoryId: 0, serviceId: 0 }
	const created = { bookingIds: [] as number[], slotIds: [] as number[] }
	let slotOffset = 0
	let referenceCounter = 0

	let audit: { record: jest.Mock }
	let policy: {
		"payment.refund_window_days": number
		"payment.forfeit_on_no_show": boolean
		"booking.client_cancel_min_hours_before": number
	}
	let service: RefundRequestService
	let bookingService: BookingService

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return

		await db.insert(users).values([
			{ id: ids.client, name: "PAY-7 client", email: `${marker}-client@example.test` },
			{ id: ids.otherClient, name: "PAY-7 other", email: `${marker}-other@example.test` },
			{ id: ids.cashier, name: "PAY-7 cashier", email: `${marker}-cashier@example.test` },
			{ id: ids.approver, name: "PAY-7 approver", email: `${marker}-approver@example.test` },
		])
		const [location, other] = await db
			.insert(locations)
			.values([
				{ code: `R${process.pid}`, name: `${marker} office`, address: "Test", region: "Test" },
				{ code: `S${process.pid}`, name: `${marker} other`, address: "Test", region: "Test" },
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
		fixture.locationId = must(location).id
		fixture.otherLocationId = must(other).id
		fixture.categoryId = must(category).id
		fixture.serviceId = must(svc).id
	})

	beforeEach(() => {
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		policy = {
			"payment.refund_window_days": 30,
			"payment.forfeit_on_no_show": true,
			"booking.client_cancel_min_hours_before": 24,
		}
		const policies = {
			get: jest.fn((key: keyof typeof policy) => Promise.resolve(policy[key])),
		} as unknown as PolicyService
		const auditService = audit as unknown as AuditService
		bookingService = new BookingService(auditService, policies)
		const paymentService = new PaymentService(
			auditService,
			bookingService,
			{} as PaymentProviderRegistry,
			{} as PaymentChannelService
		)
		service = new RefundRequestService(auditService, bookingService, paymentService, policies)
	})

	afterEach(async () => {
		if (!dbTests.ready) return
		await db.delete(notifications).where(eq(notifications.userId, ids.client))
		if (created.bookingIds.length) {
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
		if (dbTests.ready) {
			await db.delete(services).where(eq(services.id, fixture.serviceId))
			await db.delete(serviceCategories).where(eq(serviceCategories.id, fixture.categoryId))
			await db
				.delete(locations)
				.where(inArray(locations.id, [fixture.locationId, fixture.otherLocationId]))
			await db.delete(users).where(inArray(users.id, Object.values(ids)))
		}
		if (dbTests.connected) await db.$client.end()
	})

	/** A paid Booking with one item in its own slot (2 places taken) and its succeeded Payment. */
	async function paidBooking(
		options: {
			paidAt?: Date
			itemStatus?: "booked" | "no_show" | "checked_in"
			unpaid?: boolean
		} = {}
	) {
		const startsAt = new Date(days(5).getTime() + slotOffset++ * 1000)
		const [slot] = await db
			.insert(scheduleSlots)
			.values({
				serviceId: fixture.serviceId,
				locationId: fixture.locationId,
				startsAt,
				endsAt: new Date(startsAt.getTime() + 3_600_000),
				capacity: 10,
				bookedCount: 2,
			})
			.returning({ id: scheduleSlots.id })
		created.slotIds.push(must(slot).id)

		const suffix = `${process.pid % 1000}${referenceCounter++}`.padStart(6, "0").slice(-6)
		const referenceNumber = `QSPS-010110-${suffix}`
		const [booking] = await db
			.insert(bookings)
			.values({
				referenceNumber,
				clientId: ids.client,
				status: options.unpaid ? "pending_payment" : "paid",
				kind: "regular",
				totalCentavos: 150000,
				createdBy: ids.client,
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
			status: options.itemStatus ?? "booked",
		})
		const paidAt = options.paidAt ?? days(-1)
		if (options.unpaid) {
			return { bookingId, referenceNumber, paymentId: 0, slotId: must(slot).id }
		}
		const [payment] = await db
			.insert(payments)
			.values({
				bookingId,
				channelCode: "gcash",
				providerCode: "fake",
				providerReference: `${marker}-${referenceCounter}`,
				amountCentavos: 151500,
				convenienceFeeCentavos: 1500,
				status: "succeeded",
				createdAt: paidAt,
				updatedAt: paidAt,
			})
			.returning({ id: payments.id })
		return { bookingId, referenceNumber, paymentId: must(payment).id, slotId: must(slot).id }
	}

	/** RON-298: a paid Booking that staff then cancelled (BKG-8 override), its place released. */
	async function cancelledAfterPayment() {
		const booking = await paidBooking()
		await bookingService.overrideCancel(booking.bookingId, "Office closed", ids.approver, NOW)
		return booking
	}

	async function bookedCount(slotId: number) {
		const [slot] = await db
			.select({ bookedCount: scheduleSlots.bookedCount })
			.from(scheduleSlots)
			.where(eq(scheduleSlots.id, slotId))
		return must(slot).bookedCount
	}

	async function statusOf(bookingId: number) {
		const [row] = await db
			.select({ status: bookings.status })
			.from(bookings)
			.where(eq(bookings.id, bookingId))
		return must(row).status
	}

	async function paymentStatus(paymentId: number) {
		const [row] = await db
			.select({ status: payments.status })
			.from(payments)
			.where(eq(payments.id, paymentId))
		return must(row).status
	}

	const fileRefund = (referenceNumber: string, kind: "refund" | "forfeiture" = "refund") =>
		service.file(
			{ referenceNumber, kind, reason: "Client can no longer travel" },
			ids.cashier,
			undefined,
			NOW
		)

	itDb("files a refund inside the window: the Booking becomes refund_requested", async () => {
		const booking = await paidBooking()

		const result = await fileRefund(booking.referenceNumber)

		expect(result).toEqual({
			id: expect.any(Number),
			status: "requested",
			bookingStatus: "refund_requested",
		})
		expect(await statusOf(booking.bookingId)).toBe("refund_requested")
		const [request] = await db.select().from(refundRequests).where(eq(refundRequests.id, result.id))
		expect(must(request)).toMatchObject({
			kind: "refund",
			status: "requested",
			paymentId: booking.paymentId,
			requestedBy: ids.cashier,
		})
		// Audited without the free-text reason.
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "refund.request",
				actorId: ids.cashier,
				newValue: expect.not.objectContaining({ reason: expect.anything() }),
			}),
			expect.anything()
		)
	})

	itDb("refuses a refund after the refund window Policy", async () => {
		policy["payment.refund_window_days"] = 7
		const booking = await paidBooking({ paidAt: days(-8) })

		await expect(fileRefund(booking.referenceNumber)).rejects.toMatchObject({ code: "CONFLICT" })
		expect(await statusOf(booking.bookingId)).toBe("paid")
	})

	itDb("refuses a second open request for the same booking", async () => {
		const booking = await paidBooking()
		await fileRefund(booking.referenceNumber)

		await expect(fileRefund(booking.referenceNumber)).rejects.toMatchObject({ code: "CONFLICT" })
	})

	itDb(
		"approved by someone else, then settled: Booking and Payment refunded, place released, client notified",
		async () => {
			const booking = await paidBooking()
			const { id } = await fileRefund(booking.referenceNumber)

			await expect(
				service.decide({ id, decision: "approve" }, ids.approver, undefined, NOW)
			).resolves.toEqual({ id, status: "approved", bookingStatus: "refund_requested" })
			await expect(
				service.settle({ id, settlementReference: "LBP-000123" }, ids.approver, undefined, NOW)
			).resolves.toEqual({ id, status: "settled", bookingStatus: "refunded" })

			expect(await statusOf(booking.bookingId)).toBe("refunded")
			expect(await paymentStatus(booking.paymentId)).toBe("refunded")
			const [slot] = await db
				.select({ bookedCount: scheduleSlots.bookedCount })
				.from(scheduleSlots)
				.where(eq(scheduleSlots.id, booking.slotId))
			expect(must(slot).bookedCount).toBe(1)
			const [request] = await db.select().from(refundRequests).where(eq(refundRequests.id, id))
			expect(must(request)).toMatchObject({
				status: "settled",
				decidedBy: ids.approver,
				settledBy: ids.approver,
				settlementReference: "LBP-000123",
			})
			const queued = await db
				.select({ template: notifications.template })
				.from(notifications)
				.where(eq(notifications.userId, ids.client))
			expect(queued.map(row => row.template)).toContain("refund_settled")
		}
	)

	itDb("refuses the person who filed the request: segregation of duties, audited", async () => {
		const booking = await paidBooking()
		const { id } = await fileRefund(booking.referenceNumber)

		await expect(
			service.decide({ id, decision: "approve" }, ids.cashier, undefined, NOW)
		).rejects.toMatchObject({ code: "FORBIDDEN" })
		await expect(
			service.settle({ id, settlementReference: "LBP-1" }, ids.cashier, undefined, NOW)
		).rejects.toMatchObject({ code: "FORBIDDEN" })

		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "refund.approve",
				outcome: "denied",
				actorId: ids.cashier,
				reason: "segregation_of_duties",
			})
		)
		const [request] = await db.select().from(refundRequests).where(eq(refundRequests.id, id))
		expect(must(request).status).toBe("requested")
	})

	itDb("a rejected refund gives the Booking back as paid", async () => {
		const booking = await paidBooking()
		const { id } = await fileRefund(booking.referenceNumber)

		await expect(
			service.decide(
				{ id, decision: "reject", note: "Outside the agreement" },
				ids.approver,
				undefined,
				NOW
			)
		).resolves.toEqual({ id, status: "rejected", bookingStatus: "paid" })
		expect(await paymentStatus(booking.paymentId)).toBe("succeeded")
	})

	itDb("refuses to settle a refund that is not approved yet", async () => {
		const booking = await paidBooking()
		const { id } = await fileRefund(booking.referenceNumber)

		await expect(
			service.settle({ id, settlementReference: "LBP-1" }, ids.approver, undefined, NOW)
		).rejects.toMatchObject({ code: "CONFLICT" })
	})

	itDb("forfeits a paid booking whose items are all no_show once approved", async () => {
		const booking = await paidBooking({ itemStatus: "no_show" })

		const filed = await fileRefund(booking.referenceNumber, "forfeiture")
		expect(filed.bookingStatus).toBe("paid")

		await expect(
			service.decide({ id: filed.id, decision: "approve" }, ids.approver, undefined, NOW)
		).resolves.toEqual({ id: filed.id, status: "approved", bookingStatus: "forfeited" })
		expect(await paymentStatus(booking.paymentId)).toBe("succeeded")
		const queued = await db
			.select({ template: notifications.template })
			.from(notifications)
			.where(eq(notifications.userId, ids.client))
		expect(queued.map(row => row.template)).toContain("booking_forfeited")
	})

	itDb("refuses a forfeiture when the Policy is off or a service was not missed", async () => {
		const missed = await paidBooking({ itemStatus: "no_show" })
		policy["payment.forfeit_on_no_show"] = false
		await expect(fileRefund(missed.referenceNumber, "forfeiture")).rejects.toMatchObject({
			code: "CONFLICT",
		})

		policy["payment.forfeit_on_no_show"] = true
		const attended = await paidBooking()
		await expect(fileRefund(attended.referenceNumber, "forfeiture")).rejects.toMatchObject({
			code: "CONFLICT",
		})
	})

	itDb("settles a payment-exception refund without touching its Booking (PAY-6)", async () => {
		const booking = await paidBooking()
		const [duplicate] = await db
			.insert(payments)
			.values({
				bookingId: booking.bookingId,
				channelCode: "gcash",
				providerCode: "fake",
				providerReference: `${marker}-duplicate`,
				amountCentavos: 151500,
				status: "succeeded",
				needsReview: true,
				reviewResolution: "refund_requested",
			})
			.returning({ id: payments.id })
		const [request] = await db
			.insert(refundRequests)
			.values({
				bookingId: booking.bookingId,
				paymentId: must(duplicate).id,
				kind: "refund",
				reason: "Paid twice",
				requestedBy: ids.cashier,
			})
			.returning({ id: refundRequests.id })
		const id = must(request).id

		await service.decide({ id, decision: "approve" }, ids.approver, undefined, NOW)
		await service.settle({ id, settlementReference: "GC-778" }, ids.approver, undefined, NOW)

		expect(await paymentStatus(must(duplicate).id)).toBe("refunded")
		expect(await paymentStatus(booking.paymentId)).toBe("succeeded")
		expect(await statusOf(booking.bookingId)).toBe("paid")
	})

	itDb("answers 404 outside the caller's Scope and audits the denial", async () => {
		const booking = await paidBooking()
		const elsewhere: ResolvedScope = {
			nationwide: false,
			entries: [{ serviceCategoryId: null, locationId: fixture.otherLocationId }],
		}

		await expect(
			service.file(
				{ referenceNumber: booking.referenceNumber, kind: "refund", reason: "Client asked" },
				ids.cashier,
				elsewhere,
				NOW
			)
		).rejects.toMatchObject({ code: "NOT_FOUND" })
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "scope.check", outcome: "denied" })
		)
		expect(await statusOf(booking.bookingId)).toBe("paid")
	})
	describe("a paid booking cancelled by staff (RON-298)", () => {
		itDb(
			"files, approves and settles: stays cancelled until settled, then refunded; places released once",
			async () => {
				const booking = await cancelledAfterPayment()
				expect(await statusOf(booking.bookingId)).toBe("cancelled")
				expect(await bookedCount(booking.slotId)).toBe(1)

				const filed = await fileRefund(booking.referenceNumber)
				expect(filed).toEqual({
					id: expect.any(Number),
					status: "requested",
					bookingStatus: "cancelled",
				})
				expect(await statusOf(booking.bookingId)).toBe("cancelled")

				await expect(
					service.decide({ id: filed.id, decision: "approve" }, ids.approver, undefined, NOW)
				).resolves.toEqual({ id: filed.id, status: "approved", bookingStatus: "cancelled" })
				await expect(
					service.settle(
						{ id: filed.id, settlementReference: "LBP-298" },
						ids.approver,
						undefined,
						NOW
					)
				).resolves.toEqual({ id: filed.id, status: "settled", bookingStatus: "refunded" })

				expect(await statusOf(booking.bookingId)).toBe("refunded")
				expect(await paymentStatus(booking.paymentId)).toBe("refunded")
				// Released by the cancellation, not a second time by the refund.
				expect(await bookedCount(booking.slotId)).toBe(1)
				expect(audit.record).toHaveBeenCalledWith(
					expect.objectContaining({
						action: "booking.refunded",
						oldValue: { status: "cancelled" },
						newValue: expect.objectContaining({ status: "refunded", releasedScheduleSlotIds: [] }),
					}),
					expect.anything()
				)
				const queued = await db
					.select({ template: notifications.template })
					.from(notifications)
					.where(eq(notifications.userId, ids.client))
				expect(queued.map(row => row.template)).toContain("refund_settled")
			}
		)

		itDb("keeps segregation of duties: the filer may not approve", async () => {
			const booking = await cancelledAfterPayment()
			const { id } = await fileRefund(booking.referenceNumber)

			await expect(
				service.decide({ id, decision: "approve" }, ids.cashier, undefined, NOW)
			).rejects.toMatchObject({ code: "FORBIDDEN" })
		})

		itDb("a rejected refund leaves the booking cancelled, its places not taken back", async () => {
			const booking = await cancelledAfterPayment()
			const { id } = await fileRefund(booking.referenceNumber)

			await expect(
				service.decide(
					{ id, decision: "reject", note: "Refund window agreement not met" },
					ids.approver,
					undefined,
					NOW
				)
			).resolves.toEqual({ id, status: "rejected", bookingStatus: "cancelled" })
			expect(await statusOf(booking.bookingId)).toBe("cancelled")
			expect(await paymentStatus(booking.paymentId)).toBe("succeeded")
			expect(await bookedCount(booking.slotId)).toBe(1)
		})

		itDb("refuses a cancelled booking that was never paid", async () => {
			const booking = await paidBooking({ unpaid: true })
			await db.transaction(tx =>
				bookingService.cancel(tx, booking.bookingId, "client_cancelled", {
					actorId: ids.client,
					now: NOW,
				})
			)
			expect(await statusOf(booking.bookingId)).toBe("cancelled")

			await expect(fileRefund(booking.referenceNumber)).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining("cancelled before it was paid"),
			})
		})

		itDb("refuses a second request while one is open, and after one was settled", async () => {
			const booking = await cancelledAfterPayment()
			const { id } = await fileRefund(booking.referenceNumber)
			await expect(fileRefund(booking.referenceNumber)).rejects.toMatchObject({ code: "CONFLICT" })

			await service.decide({ id, decision: "approve" }, ids.approver, undefined, NOW)
			await service.settle({ id, settlementReference: "LBP-1" }, ids.approver, undefined, NOW)
			await expect(fileRefund(booking.referenceNumber)).rejects.toMatchObject({ code: "CONFLICT" })
		})

		itDb("refuses a forfeiture of a cancelled booking", async () => {
			const booking = await cancelledAfterPayment()
			await expect(fileRefund(booking.referenceNumber, "forfeiture")).rejects.toMatchObject({
				code: "CONFLICT",
			})
		})

		itDb("still applies the refund window Policy", async () => {
			policy["payment.refund_window_days"] = 7
			const booking = await paidBooking({ paidAt: days(-8) })
			await bookingService.overrideCancel(booking.bookingId, "Office closed", ids.approver, NOW)

			await expect(fileRefund(booking.referenceNumber)).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining("refund window"),
			})
		})
	})
	describe("client Cancel and request refund (RON-299)", () => {
		const cancelAndRequest = (bookingId: number, actor: string = ids.client, reason?: string) =>
			service.cancelOwnAndRequest({ bookingId, reason }, actor, NOW)

		async function templates() {
			const rows = await db
				.select({ template: notifications.template })
				.from(notifications)
				.where(eq(notifications.userId, ids.client))
			return rows.map(row => row.template)
		}

		itDb(
			"cancels, releases the place and files a refund for the service fees, then approval and settlement refund it",
			async () => {
				const booking = await paidBooking()

				const result = await cancelAndRequest(booking.bookingId, ids.client, "Trip postponed")
				expect(result).toEqual({
					id: expect.any(Number),
					status: "requested",
					bookingStatus: "cancelled",
				})
				const [row] = await db
					.select({ status: bookings.status, cancelReason: bookings.cancelReason })
					.from(bookings)
					.where(eq(bookings.id, booking.bookingId))
				expect(row).toEqual({ status: "cancelled", cancelReason: "client_cancelled" })
				expect(await bookedCount(booking.slotId)).toBe(1)
				const [request] = await db
					.select()
					.from(refundRequests)
					.where(eq(refundRequests.id, result.id))
				expect(must(request)).toMatchObject({
					kind: "refund",
					status: "requested",
					requestedBy: ids.client,
					reason: "Trip postponed",
					paymentId: booking.paymentId,
				})
				expect(await templates()).toEqual(
					expect.arrayContaining(["booking_cancelled", "refund_requested"])
				)
				expect(audit.record).toHaveBeenCalledWith(
					expect.objectContaining({
						action: "refund.request",
						actorId: ids.client,
						newValue: expect.objectContaining({ filedByClient: true, refundCentavos: 150000 }),
					}),
					expect.anything()
				)

				// Staff see it as filed by the client, for the service fees only.
				const { requests } = await service.list({}, ids.approver)
				expect(requests.find(listed => listed.id === result.id)).toMatchObject({
					filedByClient: true,
					requestedByYou: false,
					amountCentavos: 151500,
					refundCentavos: 150000,
					bookingStatus: "cancelled",
				})

				await expect(
					service.decide({ id: result.id, decision: "approve" }, ids.approver, undefined, NOW)
				).resolves.toMatchObject({ status: "approved", bookingStatus: "cancelled" })
				await expect(
					service.settle(
						{ id: result.id, settlementReference: "GC-299" },
						ids.approver,
						undefined,
						NOW
					)
				).resolves.toMatchObject({ status: "settled", bookingStatus: "refunded" })
				expect(await bookedCount(booking.slotId)).toBe(1)
				expect(await templates()).toEqual(
					expect.arrayContaining(["refund_approved", "refund_settled"])
				)
			}
		)

		itDb("a rejected client refund leaves the booking cancelled and tells the client", async () => {
			const booking = await paidBooking()
			const { id } = await cancelAndRequest(booking.bookingId)

			await expect(
				service.decide(
					{ id, decision: "reject", note: "Inside the notice period" },
					ids.approver,
					undefined,
					NOW
				)
			).resolves.toMatchObject({ status: "rejected", bookingStatus: "cancelled" })
			expect(await statusOf(booking.bookingId)).toBe("cancelled")
			expect(await templates()).toContain("refund_rejected")
		})

		itDb("refuses when the appointment is closer than the Policy notice", async () => {
			policy["booking.client_cancel_min_hours_before"] = 24 * 6
			const booking = await paidBooking()

			await expect(cancelAndRequest(booking.bookingId)).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining("144 hours"),
			})
			expect(await statusOf(booking.bookingId)).toBe("paid")
			expect(await bookedCount(booking.slotId)).toBe(2)
		})

		itDb("refuses when a service was already checked in", async () => {
			const booking = await paidBooking({ itemStatus: "checked_in" })

			await expect(cancelAndRequest(booking.bookingId)).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining("checked in"),
			})
			expect(await statusOf(booking.bookingId)).toBe("paid")
		})

		itDb("answers 404 for another client's booking and audits the denial", async () => {
			const booking = await paidBooking()

			await expect(cancelAndRequest(booking.bookingId, ids.otherClient)).rejects.toMatchObject({
				code: "NOT_FOUND",
			})
			expect(await statusOf(booking.bookingId)).toBe("paid")
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "booking.cancel_and_refund",
					outcome: "denied",
					actorId: ids.otherClient,
					reason: "not_owner",
				})
			)
		})

		itDb("refuses a second request for the same booking", async () => {
			const booking = await paidBooking()
			await cancelAndRequest(booking.bookingId)

			await expect(cancelAndRequest(booking.bookingId)).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining("already in progress"),
			})
			const requests = await db
				.select({ id: refundRequests.id })
				.from(refundRequests)
				.where(eq(refundRequests.bookingId, booking.bookingId))
			expect(requests).toHaveLength(1)
		})

		itDb("refuses an unpaid booking", async () => {
			const booking = await paidBooking({ unpaid: true })

			await expect(cancelAndRequest(booking.bookingId)).rejects.toMatchObject({
				code: "CONFLICT",
			})
			expect(await statusOf(booking.bookingId)).toBe("pending_payment")
		})

		itDb("the booking detail offers it, then shows the refund in progress", async () => {
			const booking = await paidBooking()
			const before = await bookingService.getOwn(booking.bookingId, ids.client, NOW)
			expect(before.clientCancelRefund).toEqual({
				availability: "allowed",
				refundCentavos: 150000,
				minHoursBefore: 24,
			})
			expect(before.refund).toBeNull()

			await cancelAndRequest(booking.bookingId)
			const after = await bookingService.getOwn(booking.bookingId, ids.client, NOW)
			expect(after.clientCancelRefund).toBeNull()
			expect(after.refund).toMatchObject({
				status: "requested",
				amountCentavos: 150000,
				filedByYou: true,
			})
			const mine = await bookingService.listOwn(ids.client)
			expect(mine.bookings.find(listed => listed.id === booking.bookingId)?.refundStatus).toBe(
				"requested"
			)
		})

		itDb("the booking detail says to contact BOQ inside the notice period", async () => {
			policy["booking.client_cancel_min_hours_before"] = 24 * 6
			const booking = await paidBooking()
			const detail = await bookingService.getOwn(booking.bookingId, ids.client, NOW)
			expect(detail.clientCancelRefund).toMatchObject({ availability: "contact_boq" })
		})
	})
	describe("convenience fee and decision notices for staff-filed refunds (RON-300)", () => {
		const fileWith = (
			referenceNumber: string,
			options: { includeConvenienceFee?: boolean; reason?: string } = {}
		) =>
			service.file(
				{
					referenceNumber,
					kind: "refund",
					reason: options.reason ?? "Office closed that day",
					includeConvenienceFee: options.includeConvenienceFee,
				},
				ids.cashier,
				undefined,
				NOW
			)

		async function listed(id: number) {
			const { requests } = await service.list({}, ids.approver)
			return requests.find(request => request.id === id)
		}

		async function templates() {
			const rows = await db
				.select({ template: notifications.template })
				.from(notifications)
				.where(eq(notifications.userId, ids.client))
			return rows.map(row => row.template)
		}

		itDb("without the choice refunds the service fees only", async () => {
			const booking = await paidBooking()
			const { id } = await fileWith(booking.referenceNumber)

			expect(await listed(id)).toMatchObject({
				amountCentavos: 151500,
				refundCentavos: 150000,
				includeConvenienceFee: false,
				filedByClient: false,
			})
		})

		itDb("with the choice and a reason includes the fee; audited and listed", async () => {
			const booking = await paidBooking()
			const { id } = await fileWith(booking.referenceNumber, { includeConvenienceFee: true })

			expect(await listed(id)).toMatchObject({
				refundCentavos: 151500,
				includeConvenienceFee: true,
			})
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "refund.request",
					newValue: expect.objectContaining({
						includeConvenienceFee: true,
						refundCentavos: 151500,
					}),
				}),
				expect.anything()
			)
			const detail = await bookingService.getOwn(booking.bookingId, ids.client, NOW)
			expect(detail.refund).toMatchObject({ amountCentavos: 151500, filedByYou: false })
		})

		itDb("refuses the choice without a reason and files nothing", async () => {
			const booking = await paidBooking()

			await expect(
				fileWith(booking.referenceNumber, { includeConvenienceFee: true, reason: "  " })
			).rejects.toMatchObject({ code: "BAD_REQUEST" })
			const rows = await db
				.select({ id: refundRequests.id })
				.from(refundRequests)
				.where(eq(refundRequests.bookingId, booking.bookingId))
			expect(rows).toHaveLength(0)
			expect(await statusOf(booking.bookingId)).toBe("paid")
		})

		itDb("the choice changes nothing when the payment had no convenience fee", async () => {
			const booking = await paidBooking()
			await db
				.update(payments)
				.set({ amountCentavos: 150000, convenienceFeeCentavos: 0 })
				.where(eq(payments.id, booking.paymentId))
			const { id } = await fileWith(booking.referenceNumber, { includeConvenienceFee: true })

			expect(await listed(id)).toMatchObject({
				refundCentavos: 150000,
				includeConvenienceFee: false,
			})
		})

		itDb("the client's own request never includes the fee", async () => {
			const booking = await paidBooking()
			const { id } = await service.cancelOwnAndRequest(
				{ bookingId: booking.bookingId },
				ids.client,
				NOW
			)
			expect(await listed(id)).toMatchObject({
				refundCentavos: 150000,
				includeConvenienceFee: false,
			})
		})

		itDb("the client is told when a staff-filed refund is approved", async () => {
			const booking = await paidBooking()
			const { id } = await fileWith(booking.referenceNumber)

			await service.decide({ id, decision: "approve" }, ids.approver, undefined, NOW)
			expect(await templates()).toContain("refund_approved")
		})

		itDb("the client is told when a staff-filed refund is rejected, and sees why", async () => {
			const booking = await paidBooking()
			const { id } = await fileWith(booking.referenceNumber)

			await service.decide(
				{ id, decision: "reject", note: "Not within the policy" },
				ids.approver,
				undefined,
				NOW
			)
			expect(await templates()).toContain("refund_rejected")
			const detail = await bookingService.getOwn(booking.bookingId, ids.client, NOW)
			expect(detail.refund).toMatchObject({
				status: "rejected",
				decisionNote: "Not within the policy",
			})
		})
	})
})
