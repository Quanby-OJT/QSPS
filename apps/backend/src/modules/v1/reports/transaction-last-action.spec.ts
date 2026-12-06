import { asc, eq, inArray, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
	auditLog,
	bookingItems,
	bookings,
	locations,
	payments,
	refundRequests,
	scheduleSlots,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import type { ResolvedScope } from "@/common/scope/scope-match"
import { bindDbBackedTests } from "@/testing/db-ready"

import {
	auditActionLabel,
	auditActorLabel,
	lastActionLateral,
	lastActionOf,
	type LastActionSource,
} from "./transaction-last-action"

/** The one row a query had to return. */
function must<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Expected a row")
	return value
}

const NATIONWIDE: ResolvedScope = { nationwide: true }

describe("transaction last action labels (RON-301)", () => {
	it("labels the actions the monitor shows", () => {
		expect(auditActionLabel("booking.create")).toBe("Booked")
		expect(auditActionLabel("payment.succeeded")).toBe("Paid")
		expect(auditActionLabel("booking_item.check_in")).toBe("Checked in")
		expect(auditActionLabel("document.issue")).toBe("Certificate issued")
		expect(auditActionLabel("refund.approve")).toBe("Refund approved")
	})

	it.each([
		["refund.request", "Refund requested"],
		["refund.reject", "Refund rejected"],
		["refund.settle", "Refund settled"],
		["booking.cancel", "Cancelled"],
		["booking.cancelled", "Cancelled"],
		["booking.cancel_and_refund", "Cancelled, refund requested"],
		["booking.override.cancel", "Cancelled (override)"],
		["booking_item.no_show", "No-show"],
	])("labels %s as %s", (action, label) => {
		expect(auditActionLabel(action)).toBe(label)
	})

	it("humanises an action it has no label for, and marks a refusal", () => {
		expect(auditActionLabel("booking_item.something_new")).toBe("Booking item something new")
		expect(auditActionLabel("receipt.read", "denied")).toBe("Receipt viewed (denied)")
	})

	it("names the actor, or System when there is none", () => {
		expect(auditActorLabel({ actorId: null, actorName: null, actorEmail: null })).toBe("System")
		expect(auditActorLabel({ actorId: "u1", actorName: "Ana Cruz", actorEmail: "a@x.test" })).toBe(
			"Ana Cruz"
		)
		expect(auditActorLabel({ actorId: "u1", actorName: " ", actorEmail: "a@x.test" })).toBe(
			"a@x.test"
		)
		expect(
			auditActorLabel({ actorId: "u1", actorName: null, actorEmail: "u1@no-email.invalid" })
		).toBe("u1")
	})

	it("maps a System event without a role", () => {
		const source: LastActionSource = {
			action: "payment.expired",
			outcome: "success",
			actorId: null,
			actorRole: null,
			at: new Date("2026-12-03T13:40:00.000Z"),
			actorName: null,
			actorEmail: null,
		}
		expect(lastActionOf(source, { createdAt: new Date(0), createdByName: "Ana" })).toEqual({
			lastAction: "Payment expired",
			lastActionCode: "payment.expired",
			lastActor: "System",
			lastActorRole: null,
			lastActionAt: source!.at,
		})
	})

	it("falls back to the Booking's creation when it has no audit event", () => {
		const createdAt = new Date("2026-12-01T01:00:00.000Z")
		expect(lastActionOf(null, { createdAt, createdByName: "Ana Cruz" })).toEqual({
			lastAction: "Booked",
			lastActionCode: null,
			lastActor: "Ana Cruz",
			lastActorRole: null,
			lastActionAt: createdAt,
		})
	})
})

/**
 * The LATERAL query against a real Postgres. Everything runs in one
 * transaction that is rolled back: audit_log is append-only (FND-3), so its
 * test rows must never be committed.
 */
describe("lastActionLateral (RON-301)", () => {
	const marker = `ron301-${process.pid}`
	const dbTests = bindDbBackedTests({
		label: "ron301",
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
			"audit_log",
		],
		database: db,
	})
	const itDb = dbTests.itDb

	class Rollback extends Error {}

	beforeAll(async () => {
		await dbTests.probe()
	})

	afterAll(async () => {
		if (dbTests.connected) await db.$client.end()
	})

	itDb(
		"finds the newest event across the Booking, its items, Payments and Refund requests",
		async () => {
			// Rolled back on purpose; a failed expectation still surfaces as itself.
			await db
				.transaction(async tx => {
					const clientId = `${marker}-client`
					const staffId = `${marker}-staff`
					await tx.insert(users).values([
						{ id: clientId, name: "RON-301 client", email: `${clientId}@example.test` },
						{ id: staffId, name: "RON-301 Cashier", email: `${staffId}@example.test` },
					])
					const [location, otherLocation] = await tx
						.insert(locations)
						.values([
							{ code: `R301A${process.pid}`, name: `${marker} A`, address: "T", region: "T" },
							{ code: `R301B${process.pid}`, name: `${marker} B`, address: "T", region: "T" },
						])
						.returning({ id: locations.id })
					const [category] = await tx
						.insert(serviceCategories)
						.values({ code: marker, name: marker })
						.returning({ id: serviceCategories.id })
					const [service] = await tx
						.insert(services)
						.values({
							serviceCategoryId: must(category).id,
							code: `${marker}-svc`.toUpperCase(),
							name: `${marker} service`,
							feeCentavos: 10000,
						})
						.returning({ id: services.id })
					const startsAt = new Date("2001-01-02T01:00:00.000Z")
					const slots = await tx
						.insert(scheduleSlots)
						.values(
							[must(location).id, must(otherLocation).id].map(locationId => ({
								serviceId: must(service).id,
								locationId,
								startsAt,
								endsAt: new Date(startsAt.getTime() + 3_600_000),
								capacity: 10,
							}))
						)
						.returning({ id: scheduleSlots.id, locationId: scheduleSlots.locationId })

					const suffix = String(process.pid % 10000).padStart(4, "0")
					const created = await tx
						.insert(bookings)
						.values(
							["01", "02", "03"].map(n => ({
								referenceNumber: `QSPS-010102-${suffix}${n}`,
								clientId,
								status: "paid" as const,
								kind: "regular" as const,
								totalCentavos: 10000,
								createdBy: clientId,
							}))
						)
						.returning({ id: bookings.id, createdAt: bookings.createdAt })
					const [withRefund, systemLast, noEvents] = created.map(row => row.id) as [
						number,
						number,
						number,
					]

					const items = await tx
						.insert(bookingItems)
						.values(
							[
								{ bookingId: withRefund, slot: slots[0]! },
								{ bookingId: systemLast, slot: slots[0]! },
								{ bookingId: systemLast, slot: slots[1]! },
							].map(({ bookingId, slot }) => ({
								bookingId,
								serviceId: must(service).id,
								scheduleSlotId: slot.id,
								locationId: slot.locationId,
								feeCentavos: 10000,
								status: "booked" as const,
							}))
						)
						.returning({ id: bookingItems.id })
					const [payment] = await tx
						.insert(payments)
						.values({
							bookingId: systemLast,
							channelCode: "fake",
							providerCode: "fake",
							amountCentavos: 10000,
							status: "succeeded",
						})
						.returning({ id: payments.id })
					const [refund] = await tx
						.insert(refundRequests)
						.values({
							bookingId: withRefund,
							kind: "refund",
							reason: "test",
							requestedBy: clientId,
						})
						.returning({ id: refundRequests.id })

					const event = (
						action: string,
						targetType: string,
						targetId: number,
						actorId: string | null
					) => ({
						domain: "test",
						action,
						actorId,
						actorRole: actorId === staffId ? "Cashier" : null,
						targetType,
						targetId: String(targetId),
					})
					// Inserted in order: a later row has a higher id, the timeline's order.
					for (const row of [
						event("booking.create", "booking", withRefund, clientId),
						event("booking_item.check_in", "booking_item", must(items[0]).id, staffId),
						event("refund.approve", "refund_request", must(refund).id, staffId),
						event("booking.create", "booking", systemLast, clientId),
						event("payment.collect_onsite", "payment", must(payment).id, staffId),
						event("payment.succeeded", "payment", must(payment).id, null),
						// The newest event, but on an item outside a Location-A scope.
						event("booking_item.check_in", "booking_item", must(items[2]).id, staffId),
						// Another Booking's target type with a clashing id never counts.
						event("receipt.issue", "location", noEvents, staffId),
					]) {
						await tx.insert(auditLog).values(row)
					}

					const creator = alias(users, "test_creator")
					const lastActions = async (scope: ResolvedScope) => {
						const lastAction = lastActionLateral(bookings.id, scope)
						const rows = await tx
							.select({
								id: bookings.id,
								createdAt: bookings.createdAt,
								createdByName: creator.name,
								lastAction: {
									action: lastAction.action,
									outcome: lastAction.outcome,
									actorId: lastAction.actorId,
									actorRole: lastAction.actorRole,
									at: lastAction.at,
									actorName: lastAction.actorName,
									actorEmail: lastAction.actorEmail,
								},
							})
							.from(bookings)
							.leftJoin(creator, eq(creator.id, bookings.createdBy))
							.leftJoinLateral(lastAction, sql`true`)
							.where(inArray(bookings.id, [withRefund, systemLast, noEvents]))
							.orderBy(asc(bookings.id))
						return rows.map(row => ({ id: row.id, ...lastActionOf(row.lastAction, row) }))
					}

					const nationwide = await lastActions(NATIONWIDE)
					expect(nationwide).toEqual([
						expect.objectContaining({
							id: withRefund,
							lastAction: "Refund approved",
							lastActionCode: "refund.approve",
							lastActor: "RON-301 Cashier",
							lastActorRole: "Cashier",
						}),
						expect.objectContaining({
							id: systemLast,
							lastAction: "Checked in",
							lastActor: "RON-301 Cashier",
						}),
						expect.objectContaining({
							id: noEvents,
							lastAction: "Booked",
							lastActionCode: null,
							lastActor: "RON-301 client",
							lastActionAt: must(created[2]).createdAt,
						}),
					])
					expect(nationwide[1]!.lastActionAt).toBeInstanceOf(Date)

					// Scoped to Location A, the Location-B check-in is not in the timeline.
					const scoped = await lastActions({
						nationwide: false,
						entries: [{ serviceCategoryId: null, locationId: must(location).id }],
					} as ResolvedScope)
					expect(scoped[1]).toEqual(
						expect.objectContaining({
							id: systemLast,
							lastAction: "Paid",
							lastActionCode: "payment.succeeded",
							lastActor: "System",
							lastActorRole: null,
						})
					)

					throw new Rollback()
				})
				.catch((error: unknown) => {
					if (!(error instanceof Rollback)) throw error
				})
		}
	)
})
