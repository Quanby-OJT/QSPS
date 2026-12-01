import { eq, inArray } from "drizzle-orm"

import {
	bookingItems,
	bookings,
	expediteRequests,
	formSubmissions,
	locations,
	notifications,
	policyAcceptances,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { PolicyService } from "@/common/policy/policy.service"
import type { UploadConfirmer } from "@/modules/v1/forms/form-submissions.token"
import { loadPoliciesForServices } from "@/modules/v1/policies/policy-document-rules"
import { bindDbBackedTests } from "@/testing/db-ready"

import { BookingService } from "./bookings.service"

/**
 * BKG-6: Expedite Bookings against a real database. Row locks, the slot count
 * going over capacity and the status changes can only be shown on Postgres.
 * Everything runs at a clock in 2031 on this file's own Service and Location,
 * so no real booking or slot is ever touched.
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

/** Monday 6 January 2031, 09:00 in Manila. */
const NOW = new Date("2031-01-06T01:00:00.000Z")
/** Wednesday 8 January 2031 in Manila. */
const REQUESTED_DATE = "2031-01-08"
/** 09:00 Manila on the requested date. */
const MORNING = new Date("2031-01-08T01:00:00.000Z")
const HOUR = 3_600_000

describe("BookingService expedite bookings (BKG-6)", () => {
	const marker = `bkg6-${process.pid}`
	const dbTests = bindDbBackedTests({
		label: "bkg6",
		relations: [
			"users",
			"locations",
			"service_categories",
			"services",
			"schedule_slots",
			"bookings",
			"booking_items",
			"expedite_requests",
			"form_submissions",
			"policy_acceptances",
			"policy_documents",
			"notifications",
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
	const created = { bookingIds: [] as number[], slotIds: [] as number[] }
	let slotOffset = 0

	let audit: { record: jest.Mock }
	let policies: Record<string, unknown>
	let uploads: { ownsUpload: jest.Mock; confirmUpload: jest.Mock }
	let service: BookingService
	/** Every policy version that applies on the clock date, so the request accepts them all. */
	let acceptedPolicyDocumentIds: number[] = []

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return

		await db.insert(users).values([
			{ id: fixture.clientId, name: "BKG-6 client", email: `${marker}-client@example.test` },
			{ id: fixture.staffId, name: "BKG-6 officer", email: `${marker}-staff@example.test` },
		])
		const [location] = await db
			.insert(locations)
			.values({
				code: `E${process.pid}`,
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
		acceptedPolicyDocumentIds = (
			await loadPoliciesForServices(db, [fixture.serviceId], "2031-01-06")
		).map(policy => policy.id)
	})

	beforeEach(() => {
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		policies = { "booking.expedite_enabled": true, "booking.hold_minutes": 30 }
		const policyService = {
			get: jest.fn((key: string) => Promise.resolve(policies[key])),
		} as unknown as PolicyService
		uploads = {
			ownsUpload: jest.fn().mockResolvedValue(true),
			confirmUpload: jest.fn((key: string) =>
				Promise.resolve(key.replace("form-uploads/pending/", "form-uploads/"))
			),
		}
		service = new BookingService(
			audit as unknown as AuditService,
			policyService,
			undefined,
			uploads as unknown as UploadConfirmer
		)
	})

	afterEach(async () => {
		if (!dbTests.ready) return
		await db
			.delete(notifications)
			.where(inArray(notifications.userId, [fixture.clientId, fixture.staffId]))
		const clientBookings = await db
			.select({ id: bookings.id })
			.from(bookings)
			.where(eq(bookings.clientId, fixture.clientId))
		const ids = [...new Set([...created.bookingIds, ...clientBookings.map(row => row.id)])]
		if (ids.length) {
			const items = await db
				.select({ id: bookingItems.id })
				.from(bookingItems)
				.where(inArray(bookingItems.bookingId, ids))
			if (items.length) {
				await db.delete(formSubmissions).where(
					inArray(
						formSubmissions.bookingItemId,
						items.map(item => item.id)
					)
				)
			}
			await db.delete(bookingItems).where(inArray(bookingItems.bookingId, ids))
			await db.delete(expediteRequests).where(inArray(expediteRequests.bookingId, ids))
			await db.delete(policyAcceptances).where(inArray(policyAcceptances.bookingId, ids))
			await db.delete(bookings).where(inArray(bookings.id, ids))
		}
		if (created.slotIds.length) {
			await db.delete(scheduleSlots).where(inArray(scheduleSlots.id, created.slotIds))
		}
		created.bookingIds = []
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
				bookedCount: options.bookedCount ?? 5,
				isDisabled: options.isDisabled ?? false,
			})
			.returning()
		created.slotIds.push(must(slot).id)
		return must(slot)
	}

	function request(overrides: Record<string, unknown> = {}) {
		return {
			serviceId: fixture.serviceId,
			locationId: fixture.locationId,
			requestedDate: REQUESTED_DATE,
			reason: "Flight to Lagos on 9 January, needs the vaccination first.",
			travelDocument: null,
			acceptedPolicyDocumentIds,
			...overrides,
		}
	}

	async function requestOne(overrides: Record<string, unknown> = {}) {
		const { bookingId } = await service.requestExpedite(
			request(overrides) as never,
			fixture.clientId,
			NOW
		)
		created.bookingIds.push(bookingId)
		return bookingId
	}

	async function bookingRow(id: number) {
		const [row] = await db.select().from(bookings).where(eq(bookings.id, id))
		return must(row)
	}

	async function requestRow(id: number) {
		const [row] = await db.select().from(expediteRequests).where(eq(expediteRequests.bookingId, id))
		return must(row)
	}

	async function slotCount(id: number) {
		const [row] = await db
			.select({ bookedCount: scheduleSlots.bookedCount })
			.from(scheduleSlots)
			.where(eq(scheduleSlots.id, id))
		return must(row).bookedCount
	}

	async function queuedTemplates() {
		const rows = await db
			.select({ template: notifications.template })
			.from(notifications)
			.where(eq(notifications.userId, fixture.clientId))
		return rows.map(row => row.template)
	}

	describe("requestExpedite", () => {
		itDb(
			"creates a pending_approval expedite Booking with no item and changes no slot count",
			async () => {
				const full = await makeSlot({ capacity: 5, bookedCount: 5 })

				const bookingId = await requestOne()

				const booking = await bookingRow(bookingId)
				expect(booking).toMatchObject({
					status: "pending_approval",
					kind: "expedite",
					clientId: fixture.clientId,
					createdBy: fixture.clientId,
					totalCentavos: 150000,
					holdExpiresAt: null,
				})
				expect(
					await db.select().from(bookingItems).where(eq(bookingItems.bookingId, bookingId))
				).toEqual([])
				expect(await requestRow(bookingId)).toMatchObject({
					serviceId: fixture.serviceId,
					locationId: fixture.locationId,
					requestedDate: REQUESTED_DATE,
					travelDocumentKey: null,
					decidedAt: null,
				})
				expect(await slotCount(full.id)).toBe(5)
				expect(audit.record).toHaveBeenCalledWith(
					expect.objectContaining({
						action: "booking.expedite.request",
						actorId: fixture.clientId,
						targetId: String(bookingId),
						newValue: expect.objectContaining({
							status: "pending_approval",
							kind: "expedite",
							hasTravelDocument: false,
						}),
					}),
					expect.anything()
				)
				// The reason can hold personal travel details: it is not audited.
				// Only the entries: the second argument is the transaction, which cannot be stringified.
				const entries = audit.record.mock.calls.map(call => call[0] as unknown)
				expect(JSON.stringify(entries)).not.toContain("Lagos")
			}
		)

		itDb("keeps the client's own travel document, moved out of the pending folder", async () => {
			const fileKey = `form-uploads/pending/${fixture.clientId}/0b6f1c2e-6a2b-4c4e-9f1a-1b2c3d4e5f60.pdf`
			const bookingId = await requestOne({ travelDocument: { fileKey, fileName: "ticket.pdf" } })

			expect(uploads.ownsUpload).toHaveBeenCalledWith(fileKey, fixture.clientId)
			expect(await requestRow(bookingId)).toMatchObject({
				travelDocumentKey: `form-uploads/${fixture.clientId}/0b6f1c2e-6a2b-4c4e-9f1a-1b2c3d4e5f60.pdf`,
				travelDocumentName: "ticket.pdf",
			})
		})

		itDb("refuses someone else's upload as the travel document", async () => {
			uploads.ownsUpload.mockResolvedValueOnce(false)
			const fileKey = "form-uploads/pending/someone-else/0b6f1c2e-6a2b-4c4e-9f1a-1b2c3d4e5f60.pdf"
			await expect(
				service.requestExpedite(
					request({ travelDocument: { fileKey, fileName: "ticket.pdf" } }) as never,
					fixture.clientId,
					NOW
				)
			).rejects.toMatchObject({ code: "BAD_REQUEST" })
			expect(uploads.confirmUpload).not.toHaveBeenCalled()
		})

		itDb("refuses a date that still has an open slot", async () => {
			await makeSlot({ capacity: 5, bookedCount: 4 })
			await expect(
				service.requestExpedite(request() as never, fixture.clientId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("open slots") })
		})

		itDb("allows a date whose only room is in disabled slots", async () => {
			await makeSlot({ capacity: 5, bookedCount: 0, isDisabled: true })
			await expect(requestOne()).resolves.toEqual(expect.any(Number))
		})

		itDb("refuses when the expedite Policy is off", async () => {
			policies["booking.expedite_enabled"] = false
			await expect(
				service.requestExpedite(request() as never, fixture.clientId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT" })
		})

		itDb("refuses a past date", async () => {
			await expect(
				service.requestExpedite(
					request({ requestedDate: "2031-01-05" }) as never,
					fixture.clientId,
					NOW
				)
			).rejects.toMatchObject({ code: "BAD_REQUEST" })
		})

		itDb("allows one waiting request per client", async () => {
			const first = await requestOne()
			const { referenceNumber } = await bookingRow(first)
			await expect(
				service.requestExpedite(request() as never, fixture.clientId, NOW)
			).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining(referenceNumber),
			})
		})
	})

	describe("approveExpedite", () => {
		itDb(
			"places the request in a full slot, over capacity by one, awaiting payment with a hold",
			async () => {
				const full = await makeSlot({ capacity: 5, bookedCount: 5 })
				const bookingId = await requestOne()

				await service.approveExpedite(bookingId, full.id, fixture.staffId, NOW)

				const booking = await bookingRow(bookingId)
				expect(booking.status).toBe("pending_payment")
				expect(booking.holdExpiresAt).toEqual(new Date(NOW.getTime() + 30 * 60_000))
				expect(await slotCount(full.id)).toBe(6)
				const items = await db
					.select()
					.from(bookingItems)
					.where(eq(bookingItems.bookingId, bookingId))
				expect(items).toEqual([
					expect.objectContaining({
						serviceId: fixture.serviceId,
						scheduleSlotId: full.id,
						locationId: fixture.locationId,
						feeCentavos: 150000,
						status: "booked",
					}),
				])
				expect(await requestRow(bookingId)).toMatchObject({
					decidedBy: fixture.staffId,
					decidedAt: NOW,
					rejectionReason: null,
				})
				expect(await queuedTemplates()).toContain("expedite_decision")
				expect(audit.record).toHaveBeenCalledWith(
					expect.objectContaining({
						action: "booking.expedite.approve",
						actorId: fixture.staffId,
						oldValue: { status: "pending_approval" },
						newValue: expect.objectContaining({
							status: "pending_payment",
							scheduleSlotId: full.id,
							capacity: 5,
							bookedCount: 6,
							overCapacity: true,
						}),
					}),
					expect.anything()
				)
			}
		)

		itDb("refuses a request that was already decided", async () => {
			const slot = await makeSlot({})
			const bookingId = await requestOne()
			await service.approveExpedite(bookingId, slot.id, fixture.staffId, NOW)

			await expect(
				service.approveExpedite(bookingId, slot.id, fixture.staffId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT" })
			expect(await slotCount(slot.id)).toBe(6)
		})

		itDb("refuses a slot of another service, a disabled slot, and a started slot", async () => {
			const other = await makeSlot({ serviceId: fixture.otherServiceId })
			const disabled = await makeSlot({ isDisabled: true })
			const started = await makeSlot({ startsAt: new Date(NOW.getTime() - HOUR) })
			const bookingId = await requestOne()

			for (const slot of [other, disabled, started]) {
				await expect(
					service.approveExpedite(bookingId, slot.id, fixture.staffId, NOW)
				).rejects.toMatchObject({ code: "CONFLICT" })
				expect(await slotCount(slot.id)).toBe(5)
			}
			expect((await bookingRow(bookingId)).status).toBe("pending_approval")
		})

		itDb("refuses while the client has another booking awaiting payment", async () => {
			const slot = await makeSlot({})
			const bookingId = await requestOne()
			const [unpaid] = await db
				.insert(bookings)
				.values({
					referenceNumber: `QSPS-310106-${String(process.pid % 1_000_000).padStart(6, "0")}`,
					clientId: fixture.clientId,
					status: "pending_payment",
					kind: "regular",
					totalCentavos: 1000,
					holdExpiresAt: new Date(NOW.getTime() + HOUR),
					createdBy: fixture.clientId,
				})
				.returning({ id: bookings.id, referenceNumber: bookings.referenceNumber })
			created.bookingIds.push(must(unpaid).id)

			await expect(
				service.approveExpedite(bookingId, slot.id, fixture.staffId, NOW)
			).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining(must(unpaid).referenceNumber),
			})
			expect(await slotCount(slot.id)).toBe(5)
		})
	})

	describe("rejectExpedite", () => {
		itDb("rejects with the reason and notifies the client", async () => {
			const bookingId = await requestOne()

			await service.rejectExpedite(bookingId, "No travel date given", fixture.staffId, NOW)

			expect((await bookingRow(bookingId)).status).toBe("rejected")
			expect(await requestRow(bookingId)).toMatchObject({
				decidedBy: fixture.staffId,
				decidedAt: NOW,
				rejectionReason: "No travel date given",
			})
			expect(await queuedTemplates()).toContain("expedite_decision")
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "booking.expedite.reject",
					actorId: fixture.staffId,
					oldValue: { status: "pending_approval" },
					newValue: { status: "rejected", reason: "No travel date given" },
				}),
				expect.anything()
			)
		})

		itDb("refuses to reject twice", async () => {
			const bookingId = await requestOne()
			await service.rejectExpedite(bookingId, "No travel date given", fixture.staffId, NOW)
			await expect(
				service.rejectExpedite(bookingId, "Again", fixture.staffId, NOW)
			).rejects.toMatchObject({ code: "CONFLICT" })
		})
	})
})