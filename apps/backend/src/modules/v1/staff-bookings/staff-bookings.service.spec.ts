import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { denyOutsideScope } from "@/common/scope/scope-denial"

import type { BookingService } from "../bookings/bookings.service"
import type { PaymentService } from "../payments/payments.service"
import { StaffBookingsService } from "./staff-bookings.service"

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
jest.mock("@/common/database/database.client", () => ({
	db: { select: jest.fn() },
}))
jest.mock("../bookings/bookings.service", () => ({ BookingService: jest.fn() }))
jest.mock("../payments/payments.service", () => ({ PaymentService: jest.fn() }))
// ADM-2: outside the Scope answers like a missing record, after a denied audit.
jest.mock("@/common/scope/scope-denial", () => ({
	denyOutsideScope: jest.fn(() => {
		const { ORPCError } = jest.requireMock<{
			ORPCError: new (code: string, options: { message: string }) => Error
		}>("@orpc/server")
		return Promise.reject(new ORPCError("NOT_FOUND", { message: "Booking not found" }))
	}),
}))

/** A query that resolves to `rows` however it is chained. */
function query(rows: unknown[]) {
	const chain: Record<string, unknown> = {
		from: () => chain,
		innerJoin: () => chain,
		where: () => chain,
		orderBy: () => chain,
		limit: () => Promise.resolve(rows),
		then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
			Promise.resolve(rows).then(resolve, reject),
	}
	return chain
}

/** db.select answers these row sets in order. */
function selects(...rowSets: unknown[][]) {
	const select = jest.mocked(db.select)
	select.mockReset()
	for (const rows of rowSets) select.mockReturnValueOnce(query(rows) as never)
}

/** Wednesday 2 December 2026, 09:00 in Manila. */
const NOW = new Date("2026-12-02T01:00:00.000Z")
const MANILA_SCOPE = {
	nationwide: false as const,
	entries: [{ serviceCategoryId: 1, locationId: 2 }],
}

const BOOKING = {
	id: 31,
	referenceNumber: "QSPS-261202-AB12CD",
	status: "paid",
	kind: "regular",
	clientName: "Juan Dela Cruz",
	clientEmail: "juan@example.com",
	clientMobile: "+639171234567",
	totalCentavos: 50_000,
	holdExpiresAt: null,
	cancelReason: null,
	cancelledAt: null,
	createdAt: new Date("2026-12-01T01:00:00.000Z"),
}

const item = (overrides: Record<string, unknown> = {}) => ({
	id: 41,
	serviceId: 5,
	serviceName: "Seafarer's Medical",
	serviceCategoryId: 1,
	locationId: 2,
	locationName: "Manila",
	status: "booked",
	feeCentavos: 50_000,
	scheduleSlotId: 7,
	startsAt: new Date("2026-12-03T01:00:00.000Z"),
	endsAt: new Date("2026-12-03T02:00:00.000Z"),
	slotDisabled: false,
	rescheduleCount: 0,
	...overrides,
})

const slot = (overrides: Record<string, unknown> = {}) => ({
	id: 8,
	serviceId: 5,
	locationId: 2,
	startsAt: new Date("2026-12-03T03:00:00.000Z"),
	endsAt: new Date("2026-12-03T04:00:00.000Z"),
	capacity: 5,
	bookedCount: 2,
	isDisabled: false,
	...overrides,
})

describe("StaffBookingsService (BKG-8)", () => {
	let service: StaffBookingsService
	let audit: { record: jest.Mock }
	let bookingService: {
		staffRescheduleItem: jest.Mock
		overrideReinstate: jest.Mock
		overrideCancel: jest.Mock
	}
	let paymentService: { markPaidManually: jest.Mock }

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		bookingService = {
			staffRescheduleItem: jest.fn().mockResolvedValue(undefined),
			overrideReinstate: jest.fn().mockResolvedValue(undefined),
			overrideCancel: jest.fn().mockResolvedValue(undefined),
		}
		paymentService = {
			markPaidManually: jest.fn().mockResolvedValue({ paymentId: 501, receiptNumber: "QSPS-R-1" }),
		}
		service = new StaffBookingsService(
			bookingService as unknown as BookingService,
			audit as unknown as AuditService,
			paymentService as unknown as PaymentService
		)
	})

	describe("lookup", () => {
		it("returns the Booking with its items when every item is inside the Scope", async () => {
			selects([{ id: 31 }], [BOOKING], [item()])

			const booking = await service.lookup("QSPS-261202-AB12CD", "officer-7", MANILA_SCOPE)

			expect(booking).toMatchObject({ id: 31, clientName: "Juan Dela Cruz" })
			expect(booking.items).toHaveLength(1)
			// The Service Category is only for the Scope check.
			expect(booking.items[0]).not.toHaveProperty("serviceCategoryId")
			expect(denyOutsideScope).not.toHaveBeenCalled()
		})

		it("hides a mobile-only client's placeholder email", async () => {
			selects([{ id: 31 }], [{ ...BOOKING, clientEmail: "user-1@no-email.invalid" }], [item()])

			await expect(
				service.lookup("QSPS-261202-AB12CD", "officer-7", MANILA_SCOPE)
			).resolves.toMatchObject({ clientEmail: null })
		})

		it("answers 404 and audits the denial when any item is outside the Scope", async () => {
			selects([{ id: 31 }], [BOOKING], [item(), item({ id: 42, locationId: 9 })])

			await expect(
				service.lookup("QSPS-261202-AB12CD", "officer-7", MANILA_SCOPE)
			).rejects.toMatchObject({ code: "NOT_FOUND" })
			expect(denyOutsideScope).toHaveBeenCalledWith(audit, "officer-7", {
				type: "booking",
				id: 31,
				notFoundMessage: "Booking not found",
			})
		})

		it("answers 404 for an unknown Reference Number or a Booking with no items", async () => {
			selects([])
			await expect(
				service.lookup("QSPS-261202-AB12CD", "officer-7", MANILA_SCOPE)
			).rejects.toMatchObject({ code: "NOT_FOUND" })

			selects([{ id: 31 }], [BOOKING], [])
			await expect(
				service.lookup("QSPS-261202-AB12CD", "officer-7", MANILA_SCOPE)
			).rejects.toMatchObject({ code: "NOT_FOUND" })
		})

		it("needs a signed-in staff member", async () => {
			await expect(service.lookup("QSPS-261202-AB12CD", null)).rejects.toMatchObject({
				code: "UNAUTHORIZED",
			})
		})
	})

	describe("slots", () => {
		it("lists the item's slots and marks which ones it can move to", async () => {
			selects(
				[BOOKING],
				[item()],
				[
					slot({ id: 7 }),
					slot({ id: 8 }),
					slot({ id: 9, bookedCount: 5 }),
					slot({ id: 10, isDisabled: true }),
					slot({ id: 11, startsAt: new Date("2026-12-02T00:00:00.000Z") }),
				]
			)

			const slots = await service.slots(31, 41, "2026-12-03", "officer-7", MANILA_SCOPE, NOW)

			expect(slots.map(row => [row.id, row.assignable])).toEqual([
				[7, false], // the item's current slot
				[8, true],
				[9, false], // full
				[10, false], // disabled
				[11, false], // started
			])
			expect(slots[1]).toMatchObject({ remaining: 3 })
		})

		it("answers 404 for an item of another Booking", async () => {
			selects([BOOKING], [item()])

			await expect(
				service.slots(31, 99, "2026-12-03", "officer-7", MANILA_SCOPE, NOW)
			).rejects.toMatchObject({ code: "NOT_FOUND", message: "Booking item not found" })
		})
	})

	describe("changes", () => {
		const reason = "Slot closed for a typhoon; client agreed by phone"

		it("reschedules through BookingService and returns the Booking", async () => {
			selects([BOOKING], [item()], [BOOKING], [item({ scheduleSlotId: 8 })])
			const input = { bookingId: 31, bookingItemId: 41, scheduleSlotId: 8, reason }

			const booking = await service.reschedule(input, "officer-7", MANILA_SCOPE, NOW)

			expect(bookingService.staffRescheduleItem).toHaveBeenCalledWith(input, "officer-7", NOW)
			expect(booking.items[0]).toMatchObject({ scheduleSlotId: 8 })
		})

		it("reinstates and cancels through BookingService", async () => {
			selects([BOOKING], [item()], [BOOKING], [item()])
			await service.reinstate(31, reason, "officer-7", MANILA_SCOPE, NOW)
			expect(bookingService.overrideReinstate).toHaveBeenCalledWith(31, reason, "officer-7", NOW)

			selects([BOOKING], [item()], [BOOKING], [item()])
			await service.cancel(31, reason, "officer-7", MANILA_SCOPE, NOW)
			expect(bookingService.overrideCancel).toHaveBeenCalledWith(31, reason, "officer-7", NOW)
		})

		// RON-292 (R210): the "mark paid" override goes through PaymentService.
		it("marks a booking paid through PaymentService and returns the Booking", async () => {
			selects([BOOKING], [item()], [{ ...BOOKING, status: "paid" }], [item()])

			const booking = await service.markPaid(31, reason, "officer-7", MANILA_SCOPE, NOW)

			expect(paymentService.markPaidManually).toHaveBeenCalledWith(31, reason, "officer-7", NOW)
			expect(booking.status).toBe("paid")
		})

		it("does not mark a booking outside the Scope paid (404, denial audited)", async () => {
			selects([BOOKING], [item({ locationId: 9 })])

			await expect(
				service.markPaid(31, reason, "officer-7", MANILA_SCOPE, NOW)
			).rejects.toMatchObject({ code: "NOT_FOUND" })
			expect(denyOutsideScope).toHaveBeenCalledTimes(1)
			expect(paymentService.markPaidManually).not.toHaveBeenCalled()
		})

		it("needs a signed-in staff member to mark paid", async () => {
			await expect(service.markPaid(31, reason, null, MANILA_SCOPE, NOW)).rejects.toMatchObject({
				code: "UNAUTHORIZED",
			})
			expect(paymentService.markPaidManually).not.toHaveBeenCalled()
		})

		it("changes nothing outside the Scope (404, denial audited)", async () => {
			const outside = item({ locationId: 9 })

			selects([BOOKING], [outside])
			await expect(
				service.reschedule(
					{ bookingId: 31, bookingItemId: 41, scheduleSlotId: 8, reason },
					"officer-7",
					MANILA_SCOPE,
					NOW
				)
			).rejects.toMatchObject({ code: "NOT_FOUND" })
			selects([BOOKING], [outside])
			await expect(
				service.reinstate(31, reason, "officer-7", MANILA_SCOPE, NOW)
			).rejects.toMatchObject({ code: "NOT_FOUND" })
			selects([BOOKING], [outside])
			await expect(
				service.cancel(31, reason, "officer-7", MANILA_SCOPE, NOW)
			).rejects.toMatchObject({ code: "NOT_FOUND" })

			expect(denyOutsideScope).toHaveBeenCalledTimes(3)
			expect(bookingService.staffRescheduleItem).not.toHaveBeenCalled()
			expect(bookingService.overrideReinstate).not.toHaveBeenCalled()
			expect(bookingService.overrideCancel).not.toHaveBeenCalled()
		})
	})
})
