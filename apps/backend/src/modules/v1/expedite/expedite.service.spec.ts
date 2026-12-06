import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { PolicyService } from "@/common/policy/policy.service"
import type { FileStorage } from "@/common/storage/file-storage"

import type { BookingService } from "../bookings/bookings.service"
import { ExpediteService } from "./expedite.service"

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
		leftJoin: () => chain,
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

/** Monday 30 November 2026, 09:00 in Manila. */
const NOW = new Date("2026-11-30T01:00:00.000Z")
const MANILA_SCOPE = {
	nationwide: false as const,
	entries: [{ serviceCategoryId: 1, locationId: 2 }],
}
const CEBU_SCOPE = {
	nationwide: false as const,
	entries: [{ serviceCategoryId: 1, locationId: 9 }],
}

const requestRow = {
	bookingId: 31,
	referenceNumber: "QSPS-261130-AB12CD",
	status: "pending_approval",
	clientId: "client-1",
	totalCentavos: 150000,
	holdExpiresAt: null,
	createdAt: NOW,
	serviceId: 1,
	serviceName: "Yellow fever vaccination",
	serviceCategoryId: 1,
	locationId: 2,
	locationName: "Manila",
	requestedDate: "2026-12-02",
	reason: "Flight on 3 December",
	travelDocumentKey: "form-uploads/client-1/0b6f1c2e-6a2b-4c4e-9f1a-1b2c3d4e5f60.pdf",
	travelDocumentName: "ticket.pdf",
	decidedAt: null,
	rejectionReason: null,
	clientName: "Juan Dela Cruz",
	clientEmail: "client-1@no-email.invalid",
	clientMobile: "09171234567",
	decidedByName: null,
}

describe("ExpediteService (BKG-6)", () => {
	let service: ExpediteService
	let audit: { record: jest.Mock }
	let bookingService: {
		requestExpedite: jest.Mock
		approveExpedite: jest.Mock
		rejectExpedite: jest.Mock
	}
	let storage: { read: jest.Mock }

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		bookingService = {
			requestExpedite: jest.fn().mockResolvedValue({ bookingId: 31 }),
			approveExpedite: jest.fn().mockResolvedValue(undefined),
			rejectExpedite: jest.fn().mockResolvedValue(undefined),
		}
		storage = { read: jest.fn() }
		service = new ExpediteService(
			bookingService as unknown as BookingService,
			audit as unknown as AuditService,
			{
				get: jest.fn((key: string) =>
					Promise.resolve(
						(
							{
								"booking.expedite_enabled": true,
								"booking.expedite_short_notice_hours": 0,
								"booking.expedite_max_days_ahead": 90,
							} as Record<string, unknown>
						)[key]
					)
				),
			} as unknown as PolicyService,
			storage as unknown as FileStorage
		)
	})

	it("reads the Expedite Policy: open, short-notice window and horizon", async () => {
		await expect(service.settings()).resolves.toEqual({
			enabled: true,
			shortNoticeHours: 0,
			maxDaysAhead: 90,
		})
	})

	it("creates the request through BookingService and shows it to the client", async () => {
		selects([requestRow])
		const input = {
			serviceId: 1,
			locationId: 2,
			requestedDate: "2026-12-02",
			reason: "Flight on 3 December",
			acceptedPolicyDocumentIds: [],
		}

		const view = await service.request(input, "client-1", NOW)

		expect(bookingService.requestExpedite).toHaveBeenCalledWith(input, "client-1", NOW)
		expect(view).toMatchObject({
			bookingId: 31,
			status: "pending_approval",
			travelDocumentName: "ticket.pdf",
			feeCentavos: 150000,
			assignedSlot: null,
		})
		// The client never gets the storage key.
		expect(view).not.toHaveProperty("travelDocumentKey")
	})

	it("needs a signed-in client for their own list", async () => {
		await expect(service.mine(null)).rejects.toMatchObject({ code: "UNAUTHORIZED" })
	})

	it("approves inside the Scope through BookingService and returns the decided request", async () => {
		selects(
			[requestRow],
			[{ ...requestRow, status: "pending_payment", decidedAt: NOW, decidedByName: "Alex" }],
			[{ bookingId: 31, scheduleSlotId: 7, startsAt: NOW, endsAt: NOW }]
		)

		const view = await service.approve(31, 7, "officer-1", MANILA_SCOPE, NOW)

		expect(bookingService.approveExpedite).toHaveBeenCalledWith(31, 7, "officer-1", NOW)
		expect(view).toMatchObject({
			status: "pending_payment",
			decidedByName: "Alex",
			assignedSlot: { scheduleSlotId: 7 },
			// PRC-2b: a mobile-only client's placeholder is never shown.
			clientEmail: null,
			hasTravelDocument: true,
		})
	})

	it("answers 404 and audits the denial outside the Scope, deciding nothing", async () => {
		selects([requestRow])
		await expect(service.approve(31, 7, "officer-1", CEBU_SCOPE, NOW)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "scope.check",
				outcome: "denied",
				actorId: "officer-1",
				targetType: "booking",
				targetId: "31",
			})
		)
		expect(bookingService.approveExpedite).not.toHaveBeenCalled()

		selects([requestRow])
		await expect(service.reject(31, "No", "officer-1", CEBU_SCOPE, NOW)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
		expect(bookingService.rejectExpedite).not.toHaveBeenCalled()
	})

	it("answers 404 for a request that does not exist", async () => {
		selects([])
		await expect(service.approve(99, 7, "officer-1", MANILA_SCOPE, NOW)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
	})

	it("rejects with the reason through BookingService", async () => {
		selects(
			[requestRow],
			[{ ...requestRow, status: "rejected", decidedAt: NOW, rejectionReason: "No ticket" }],
			[]
		)
		await expect(
			service.reject(31, "No ticket", "officer-1", MANILA_SCOPE, NOW)
		).resolves.toMatchObject({ status: "rejected", rejectionReason: "No ticket" })
		expect(bookingService.rejectExpedite).toHaveBeenCalledWith(31, "No ticket", "officer-1", NOW)
	})

	it("lists the date's slots and marks which can be assigned", async () => {
		selects(
			[requestRow],
			[
				{
					id: 7,
					startsAt: new Date("2026-12-02T01:00:00.000Z"),
					endsAt: new Date("2026-12-02T02:00:00.000Z"),
					capacity: 5,
					bookedCount: 5,
					isDisabled: false,
				},
				{
					id: 8,
					startsAt: new Date("2026-12-02T02:00:00.000Z"),
					endsAt: new Date("2026-12-02T03:00:00.000Z"),
					capacity: 5,
					bookedCount: 0,
					isDisabled: true,
				},
			]
		)

		await expect(service.slots(31, "2026-12-02", "officer-1", MANILA_SCOPE, NOW)).resolves.toEqual([
			expect.objectContaining({ id: 7, remaining: 0, assignable: true }),
			expect.objectContaining({ id: 8, remaining: 5, assignable: false }),
		])
	})

	it("returns the travel document's bytes and audits the read", async () => {
		selects([requestRow])
		const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])
		storage.read.mockResolvedValue(pdf)

		await expect(service.document(31, "officer-1", MANILA_SCOPE)).resolves.toEqual({
			fileName: "QSPS-261130-AB12CD-travel-document.pdf",
			contentType: "application/pdf",
			body: pdf,
		})
		expect(storage.read).toHaveBeenCalledWith(requestRow.travelDocumentKey)
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "booking.expedite.document_read",
				actorId: "officer-1",
				targetId: "31",
			})
		)
	})

	it("answers 404 when there is no travel document, or it is not a PDF or image", async () => {
		selects([{ ...requestRow, travelDocumentKey: null }])
		await expect(service.document(31, "officer-1", MANILA_SCOPE)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})

		selects([requestRow])
		storage.read.mockResolvedValue(new Uint8Array([0x4d, 0x5a]))
		await expect(service.document(31, "officer-1", MANILA_SCOPE)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
		expect(audit.record).not.toHaveBeenCalled()
	})
})
