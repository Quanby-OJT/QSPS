import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { PolicyService } from "@/common/policy/policy.service"

import type { BookingService } from "../bookings/bookings.service"
import { VipService } from "./vip.service"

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
// Passed in by hand below; mocked so their dependencies are not loaded.
jest.mock("@/common/policy/policy.service", () => ({ PolicyService: jest.fn() }))
jest.mock("../bookings/bookings.service", () => ({ BookingService: jest.fn() }))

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

const input = {
	clientId: "client-1",
	scheduleSlotId: 7,
	justification: "Department of Health Secretary, per the Director's memo",
	acceptedPolicyDocumentIds: [3],
}

describe("VipService (BKG-7)", () => {
	let service: VipService
	let audit: { record: jest.Mock }
	let bookingService: { create: jest.Mock }

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		bookingService = { create: jest.fn().mockResolvedValue({ id: 31, kind: "vip" }) }
		service = new VipService(
			bookingService as unknown as BookingService,
			audit as unknown as AuditService,
			{ get: jest.fn().mockResolvedValue(10) } as unknown as PolicyService
		)
	})

	describe("createBooking", () => {
		it("books the client through BookingService as a VIP Booking with the justification", async () => {
			selects([{ id: 7, locationId: 2, serviceCategoryId: 1 }], [{ id: "client-1" }])

			await expect(
				service.createBooking(input, "officer-7", MANILA_SCOPE, NOW)
			).resolves.toMatchObject({ kind: "vip" })
			expect(bookingService.create).toHaveBeenCalledWith(
				{ items: [{ scheduleSlotId: 7 }], acceptedPolicyDocumentIds: [3] },
				"officer-7",
				NOW,
				{ kind: "vip", clientId: "client-1", justification: input.justification }
			)
		})

		it("passes the questionnaire answers with the slot", async () => {
			selects([{ id: 7, locationId: 2, serviceCategoryId: 1 }], [{ id: "client-1" }])
			const form = { formTemplateId: 4, answers: { q1: "yes" } }

			await service.createBooking({ ...input, form }, "officer-7", MANILA_SCOPE, NOW)

			expect(bookingService.create).toHaveBeenCalledWith(
				expect.objectContaining({ items: [{ scheduleSlotId: 7, form }] }),
				"officer-7",
				NOW,
				expect.anything()
			)
		})

		it("answers 404 and audits a slot outside the Scope, booking nothing", async () => {
			selects([{ id: 7, locationId: 9, serviceCategoryId: 1 }])

			await expect(
				service.createBooking(input, "officer-7", MANILA_SCOPE, NOW)
			).rejects.toMatchObject({ code: "NOT_FOUND" })
			expect(audit.record).toHaveBeenCalledWith({
				domain: "bookings",
				action: "booking.vip.create",
				outcome: "denied",
				actorId: "officer-7",
				targetType: "schedule_slot",
				targetId: "7",
				reason: "outside_scope",
			})
			expect(bookingService.create).not.toHaveBeenCalled()
		})

		it("answers 404 for a slot or a client that does not exist", async () => {
			selects([])
			await expect(
				service.createBooking(input, "officer-7", MANILA_SCOPE, NOW)
			).rejects.toMatchObject({ code: "NOT_FOUND" })

			selects([{ id: 7, locationId: 2, serviceCategoryId: 1 }], [])
			await expect(
				service.createBooking(input, "officer-7", MANILA_SCOPE, NOW)
			).rejects.toMatchObject({ code: "NOT_FOUND", message: "Client not found" })
			expect(bookingService.create).not.toHaveBeenCalled()
		})

		it("needs a signed-in staff member", async () => {
			await expect(service.createBooking(input, null, MANILA_SCOPE, NOW)).rejects.toMatchObject({
				code: "UNAUTHORIZED",
			})
		})
	})

	describe("slots", () => {
		it("lists the date's slots, full ones included, with the day's VIP count", async () => {
			selects(
				[{ serviceCategoryId: 1 }],
				[
					{
						id: 7,
						startsAt: new Date("2026-12-04T00:00:00.000Z"),
						endsAt: new Date("2026-12-04T04:00:00.000Z"),
						capacity: 20,
						bookedCount: 20,
						isDisabled: false,
					},
					{
						id: 8,
						startsAt: new Date("2026-12-04T05:00:00.000Z"),
						endsAt: new Date("2026-12-04T09:00:00.000Z"),
						capacity: 20,
						bookedCount: 3,
						isDisabled: true,
					},
				],
				[{ count: 1 }]
			)

			await expect(
				service.slots(1, 2, "2026-12-04", "officer-7", MANILA_SCOPE, NOW)
			).resolves.toEqual({
				date: "2026-12-04",
				dailyLimit: 10,
				used: 1,
				slots: [
					expect.objectContaining({ id: 7, remaining: 0, assignable: true }),
					expect.objectContaining({ id: 8, remaining: 17, assignable: false }),
				],
			})
		})

		it("lists nothing outside the Scope", async () => {
			selects([{ serviceCategoryId: 1 }])
			await expect(
				service.slots(1, 9, "2026-12-04", "officer-7", MANILA_SCOPE, NOW)
			).resolves.toEqual({ date: "2026-12-04", dailyLimit: 10, used: 0, slots: [] })
		})
	})
})
