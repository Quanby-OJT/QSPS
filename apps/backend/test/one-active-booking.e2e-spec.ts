import { type INestApplication } from "@nestjs/common"
import { randomBytes, randomUUID, scryptSync } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "@jest/globals"
import { eq, inArray, isNull } from "drizzle-orm"
import request from "supertest"
import { type App } from "supertest/types"

import { getAuth } from "@repo/auth"
import {
	accounts,
	bookingItems,
	bookings,
	locations,
	policyAcceptances,
	policyDocuments,
	roles,
	scheduleSlots,
	serviceCategories,
	services,
	userRoles,
	users,
} from "@repo/db/schema"

import { createApplication } from "../src/bootstrap"
import { db } from "../src/common/database/database.client"
import { resolveE2eAdminPassword } from "./e2e-admin-password"

/**
 * RON-250 (R232): one active schedule per client, through the real HTTP stack.
 *
 * The suite makes its own verified Client account and its own future slots,
 * so it does not depend on (or disturb) the seeded clients' bookings, and
 * removes what it created afterwards.
 */

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

/** The same scrypt format `packages/db/src/seed.ts` stores, which Better Auth verifies. */
function hashPassword(password: string): string {
	const salt = randomBytes(16).toString("hex")
	const key = scryptSync(password.normalize("NFKC"), salt, 64, {
		N: 16384,
		r: 16,
		p: 1,
		maxmem: 128 * 16384 * 16 * 2,
	})
	return `${salt}:${key.toString("hex")}`
}

describe("one active booking per client (RON-250, e2e)", () => {
	let app: INestApplication<App>
	let cookie = ""
	const runId = randomUUID()
	const userId = `e2e-ron250-${runId}`
	const email = `ron250-${runId}@e2e.qsps.local`
	const password = resolveE2eAdminPassword()
	const slotIds: number[] = []
	const serviceIds: number[] = []
	let acceptedPolicyDocumentIds: number[] = []
	let firstServiceSlot = 0
	let secondServiceSlot = 0
	let laterSlot = 0

	const server = () => app.getHttpServer()

	const book = (scheduleSlotIds: number[]) =>
		request(server())
			.post("/api/v1/bookings")
			.set("Cookie", cookie)
			.send({
				items: scheduleSlotIds.map(scheduleSlotId => ({ scheduleSlotId })),
				acceptedPolicyDocumentIds,
			})

	beforeAll(async () => {
		app = (await createApplication()) as INestApplication<App>
		await app.init()

		// A verified Client with a password, as the seeder makes them.
		const [clientRole] = await db
			.select({ id: roles.id })
			.from(roles)
			.where(eq(roles.name, "Client"))
		if (!clientRole) throw new Error("Run pnpm db:seed first: the Client role is missing")
		await db.insert(users).values({
			id: userId,
			name: "RON-250 e2e client",
			email,
			emailVerified: true,
			accountType: "client",
		})
		await db.insert(accounts).values({
			id: randomUUID(),
			accountId: userId,
			providerId: "credential",
			userId,
			password: hashPassword(password),
		})
		await db.insert(userRoles).values({ userId, roleId: clientRole.id })

		// Signed in from server code, as the walk-in invitation does: the HTTP
		// sign-in route needs a CAPTCHA token when CAPTCHA_SECRET_KEY is set.
		const signIn = await getAuth().api.signInEmail({
			body: { email, password },
			returnHeaders: true,
		})
		cookie = signIn.headers
			.getSetCookie()
			.map(line => line.split(";")[0])
			.join("; ")
		expect(cookie).toContain("session_token")

		// Two Services of its own (active, no questionnaire), at a seeded active Location.
		const [category] = await db
			.select({ id: serviceCategories.id })
			.from(serviceCategories)
			.orderBy(serviceCategories.id)
			.limit(1)
		const [location] = await db
			.select({ id: locations.id })
			.from(locations)
			.where(eq(locations.isActive, true))
			.orderBy(locations.id)
			.limit(1)
		if (!category || !location) {
			throw new Error("Run pnpm db:seed first: a service category and a location are needed")
		}
		const code = runId.slice(0, 8).toUpperCase()
		const [first, second] = await db
			.insert(services)
			.values(
				["A", "B"].map(suffix => ({
					serviceCategoryId: category.id,
					code: `E2E-R250-${code}-${suffix}`,
					name: `RON-250 e2e service ${code} ${suffix}`,
					feeCentavos: 10000,
				}))
			)
			.returning({ id: services.id })
		if (!first || !second) throw new Error("The e2e services could not be created")
		serviceIds.push(first.id, second.id)

		// Far in the future, at a random minute, so reruns never meet the unique key.
		const base = Date.now() + (400 + Math.floor(Math.random() * 400)) * DAY_MS
		const start = new Date(base - (base % 60_000))
		const slot = (serviceId: number, startsAt: Date) => ({
			serviceId,
			locationId: location.id,
			startsAt,
			endsAt: new Date(startsAt.getTime() + HOUR_MS),
			capacity: 5,
		})
		const created = await db
			.insert(scheduleSlots)
			.values([
				slot(first.id, start),
				slot(second.id, start),
				slot(first.id, new Date(start.getTime() + 2 * DAY_MS)),
			])
			.returning({ id: scheduleSlots.id })
		slotIds.push(...created.map(row => row.id))
		;[firstServiceSlot, secondServiceSlot, laterSlot] = slotIds as [number, number, number]

		// Accept every written policy not withdrawn (ADM-9): the API ignores ids
		// that do not apply. Read from the database rather than
		// GET /bookings/policies, which the demo seed's non-UUID document keys
		// make fail output validation.
		const policies = await db
			.select({ id: policyDocuments.id })
			.from(policyDocuments)
			.where(isNull(policyDocuments.withdrawnAt))
		acceptedPolicyDocumentIds = policies.map(row => row.id)
	})

	afterAll(async () => {
		try {
			const own = await db
				.select({ id: bookings.id })
				.from(bookings)
				.where(eq(bookings.clientId, userId))
			const ownIds = own.map(row => row.id)
			if (ownIds.length > 0) {
				await db.delete(policyAcceptances).where(inArray(policyAcceptances.bookingId, ownIds))
				await db.delete(bookingItems).where(inArray(bookingItems.bookingId, ownIds))
				await db.delete(bookings).where(inArray(bookings.id, ownIds))
			}
			if (slotIds.length > 0) {
				await db.delete(scheduleSlots).where(inArray(scheduleSlots.id, slotIds))
			}
			if (serviceIds.length > 0) {
				await db.delete(services).where(inArray(services.id, serviceIds))
			}
			// Audit entries and queued notifications may still name the account;
			// then it stays, which is harmless in a test database.
			await db
				.delete(users)
				.where(eq(users.id, userId))
				.catch(() => undefined)
		} finally {
			await app?.close()
			await db.$client.end()
		}
	})

	let bookingId = 0

	it("books several Services in one checkout when the client has no active booking", async () => {
		const response = await book([firstServiceSlot, secondServiceSlot])

		expect(response.status).toBe(200)
		expect(response.body.status).toBe("pending_payment")
		expect(response.body.items).toHaveLength(2)
		bookingId = response.body.id as number
	})

	it("refuses a second checkout while the first is unpaid, with the typed error", async () => {
		const response = await book([laterSlot])

		expect(response.status).toBe(409)
		expect(response.body).toMatchObject({
			defined: true,
			code: "ACTIVE_BOOKING_EXISTS",
			status: 409,
			message: expect.stringContaining("awaiting payment"),
			data: { bookingId, reason: "unpaid", referenceNumber: expect.any(String) },
		})
	})

	it("still refuses it once the booking is paid and its appointment is upcoming", async () => {
		await db.update(bookings).set({ status: "paid" }).where(eq(bookings.id, bookingId))

		const response = await book([laterSlot])

		expect(response.status).toBe(409)
		expect(response.body).toMatchObject({
			code: "ACTIVE_BOOKING_EXISTS",
			message: expect.stringContaining("upcoming appointment"),
			data: { bookingId, reason: "upcoming" },
		})
	})

	it("allows a new booking once the paid booking's appointments are over", async () => {
		const past = new Date(Date.now() - 2 * DAY_MS)
		await db
			.update(scheduleSlots)
			.set({ startsAt: past, endsAt: new Date(past.getTime() + HOUR_MS) })
			.where(inArray(scheduleSlots.id, [firstServiceSlot, secondServiceSlot]))

		const response = await book([laterSlot])

		expect(response.status).toBe(200)
		expect(response.body.status).toBe("pending_payment")
	})
})
