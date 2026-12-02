import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"

import { deviceTokens, users } from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { bindDbBackedTests } from "@/testing/db-ready"

import { MeDeviceTokensService } from "./me-device-tokens.service"

/** Push tokens of the signed-in user's phones (MOB-5) against a real database. */
describe("MOB-5 device tokens", () => {
	const tests = bindDbBackedTests({
		label: "mob5",
		relations: ["users", "device_tokens"],
		database: db,
	})
	const itDb = tests.itDb
	const owner = `mob5-${randomUUID()}`
	const other = `mob5-${randomUUID()}`
	const token = `mob5-token-${randomUUID()}`
	const audit = { record: jest.fn().mockResolvedValue(undefined) }
	const service = new MeDeviceTokensService(audit as unknown as AuditService)

	beforeAll(async () => {
		await tests.probe()
		if (!tests.ready) return
		await db.insert(users).values([
			{ id: owner, name: "Push owner", email: `${owner}@example.test` },
			{ id: other, name: "Push other", email: `${other}@example.test` },
		])
	})

	beforeEach(async () => {
		jest.clearAllMocks()
		if (!tests.ready) return
		await db.delete(deviceTokens).where(inArray(deviceTokens.userId, [owner, other]))
	})

	afterAll(async () => {
		if (tests.ready) {
			await db.delete(deviceTokens).where(inArray(deviceTokens.userId, [owner, other]))
			await db.delete(users).where(inArray(users.id, [owner, other]))
		}
		if (tests.connected) await db.$client.end()
	})

	async function rows() {
		return db.select().from(deviceTokens).where(eq(deviceTokens.token, token))
	}

	itDb("registers a phone and audits it without the token", async () => {
		await expect(service.register(owner, "android", token)).resolves.toEqual({ ok: true })

		expect(await rows()).toEqual([expect.objectContaining({ userId: owner, platform: "android" })])
		expect(audit.record).toHaveBeenCalledTimes(1)
		const [event] = audit.record.mock.calls[0] as [Record<string, unknown>]
		expect(event).toMatchObject({ action: "push.device_registered", actorId: owner })
		expect(JSON.stringify(event)).not.toContain(token)
	})

	itDb("registering the same phone again keeps one row and writes no new audit entry", async () => {
		await service.register(owner, "android", token)
		audit.record.mockClear()

		await service.register(owner, "android", token)

		expect(await rows()).toHaveLength(1)
		expect(audit.record).not.toHaveBeenCalled()
	})

	itDb("moves a phone to the account that registers it last", async () => {
		await service.register(other, "android", token)
		await service.register(owner, "android", token)

		expect(await rows()).toEqual([expect.objectContaining({ userId: owner })])
		expect(audit.record).toHaveBeenLastCalledWith(
			expect.objectContaining({ newValue: { platform: "android", movedFromAnotherAccount: true } }),
			expect.anything()
		)
	})

	itDb("removes the caller's own phone", async () => {
		await service.register(owner, "ios", token)
		audit.record.mockClear()

		await expect(service.remove(owner, token)).resolves.toEqual({ ok: true })

		expect(await rows()).toEqual([])
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "push.device_removed", oldValue: { platform: "ios" } }),
			expect.anything()
		)
	})

	itDb("never removes another account's phone", async () => {
		await service.register(other, "android", token)
		audit.record.mockClear()

		await service.remove(owner, token)

		expect(await rows()).toEqual([expect.objectContaining({ userId: other })])
		expect(audit.record).not.toHaveBeenCalled()
	})
})
