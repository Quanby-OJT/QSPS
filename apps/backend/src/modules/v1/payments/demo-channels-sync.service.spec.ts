import { inArray } from "drizzle-orm"

import { paymentChannels } from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import type { ChangeApprovalService } from "@/common/change-approval/change-approval.service"
import { db } from "@/common/database/database.client"
import type * as EnvConfig from "@/config/env.config"
import { env } from "@/config/env.config"
import { bindDbBackedTests } from "@/testing/db-ready"

import { DemoChannelsSyncService } from "./demo-channels-sync.service"
import { PaymentChannelService } from "./payment-channels.service"
import { buildPaymentProviders, PaymentProviderRegistry } from "./providers/provider-registry"

/**
 * RON-285 / RON-286: the seeded gcash, maya, card and linkbiz channels follow
 * the demo switch at startup. Runs against a real database (the seeded
 * channel rows) and puts every row back afterwards. Skips without Postgres.
 */
// ESM-only packages Jest cannot load.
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
jest.mock("@/config/env.config", () => {
	const actual = jest.requireActual<typeof EnvConfig>("@/config/env.config")
	return { ...actual, env: { ...actual.env, DEMO_MODE: true, PAYMENT_FAKE_ENABLED: false } }
})

const mutableEnv = env as unknown as { DEMO_MODE: boolean }

const DEMO_CHANNELS = ["gcash", "maya", "card", "linkbiz"]

describe("DemoChannelsSyncService (RON-285, RON-286)", () => {
	const dbTests = bindDbBackedTests({
		label: "ron286",
		relations: ["payment_channels"],
		database: db,
	})
	const itDb = dbTests.itDb
	const audit = { record: jest.fn().mockResolvedValue(undefined) }
	let saved: (typeof paymentChannels.$inferSelect)[] = []

	function service(demoMode: boolean) {
		mutableEnv.DEMO_MODE = demoMode
		const registry = new PaymentProviderRegistry(buildPaymentProviders({ warn: jest.fn() }))
		return {
			registry,
			sync: new DemoChannelsSyncService(audit as unknown as AuditService, registry),
		}
	}

	async function rows() {
		const found = await db
			.select()
			.from(paymentChannels)
			.where(inArray(paymentChannels.code, DEMO_CHANNELS))
		return Object.fromEntries(found.map(row => [row.code, row]))
	}

	async function setChannel(code: string, providerCode: string | null, isEnabled: boolean) {
		await db
			.update(paymentChannels)
			.set({ providerCode, isEnabled })
			.where(inArray(paymentChannels.code, [code]))
	}

	beforeAll(async () => {
		await dbTests.probe()
		if (!dbTests.ready) return
		saved = await db
			.select()
			.from(paymentChannels)
			.where(inArray(paymentChannels.code, DEMO_CHANNELS))
	})

	beforeEach(async () => {
		audit.record.mockClear()
		if (!dbTests.ready) return
		// Start each test from the seeded state: no provider, disabled.
		for (const code of DEMO_CHANNELS) await setChannel(code, null, false)
	})

	afterAll(async () => {
		mutableEnv.DEMO_MODE = true
		if (dbTests.ready) {
			for (const row of saved) await setChannel(row.code, row.providerCode, row.isEnabled)
		}
		if (dbTests.connected) await db.$client.end()
	})

	itDb("with demo mode on, links gcash, maya, card and linkbiz to their simulators", async () => {
		const { sync } = service(true)
		const changes = await sync.sync(true)

		expect(changes.map(change => change.code).sort()).toEqual([...DEMO_CHANNELS].sort())
		const after = await rows()
		expect(after.gcash).toMatchObject({ providerCode: "demo-gcash", isEnabled: true })
		expect(after.maya).toMatchObject({ providerCode: "demo-maya", isEnabled: true })
		expect(after.card).toMatchObject({ providerCode: "demo-card", isEnabled: true })
		expect(after.linkbiz).toMatchObject({ providerCode: "demo-linkbiz", isEnabled: true })

		// Audited as a System action, one entry per channel.
		expect(audit.record).toHaveBeenCalledTimes(4)
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "payments.demo-channel-sync",
				action: "payment_channel.demo_link",
				actorId: null,
				targetType: "payment_channel",
				targetId: "linkbiz",
				oldValue: { providerCode: null, isEnabled: false },
				newValue: { providerCode: "demo-linkbiz", isEnabled: true },
			}),
			expect.anything()
		)
	})

	itDb("leaves a channel an administrator pointed at another gateway alone", async () => {
		await setChannel("maya", "fake", true)
		const { sync } = service(true)
		const changes = await sync.sync(true)

		expect(changes.map(change => change.code)).not.toContain("maya")
		expect((await rows()).maya).toMatchObject({ providerCode: "fake", isEnabled: true })
	})

	itDb("changes nothing when run again", async () => {
		const { sync } = service(true)
		await sync.sync(true)
		audit.record.mockClear()

		expect(await sync.sync(true)).toEqual([])
		expect(audit.record).not.toHaveBeenCalled()
	})

	itDb("with demo mode on, the Landbank channel is offered through demo-linkbiz", async () => {
		const { sync, registry } = service(true)
		await sync.sync(true)
		const channels = new PaymentChannelService(
			audit as unknown as AuditService,
			registry,
			{} as ChangeApprovalService
		)

		const usable = await channels.findUsable("linkbiz")
		expect(usable?.provider.code).toBe("demo-linkbiz")
		expect(usable?.provider.isSimulated).toBe(true)
		expect(usable?.provider.display).toMatchObject({
			brand: "linkbiz",
			brandName: "Landbank Link.Biz",
		})
	})

	itDb("with demo mode off, disables the demo channels and keeps their provider", async () => {
		await service(true).sync.sync(true)
		audit.record.mockClear()

		const { sync, registry } = service(false)
		const changes = await sync.sync(false)

		expect(changes.map(change => change.code).sort()).toEqual([...DEMO_CHANNELS].sort())
		const after = await rows()
		expect(after.linkbiz).toMatchObject({ providerCode: "demo-linkbiz", isEnabled: false })
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "payment_channel.demo_disable",
				actorId: null,
				targetId: "linkbiz",
				oldValue: { providerCode: "demo-linkbiz", isEnabled: true },
				newValue: { providerCode: "demo-linkbiz", isEnabled: false },
			}),
			expect.anything()
		)

		// Not offered: disabled, and its provider is not registered.
		expect(registry.find("demo-linkbiz")).toBeUndefined()
		const channels = new PaymentChannelService(
			audit as unknown as AuditService,
			registry,
			{} as ChangeApprovalService
		)
		expect(await channels.findUsable("linkbiz")).toBeUndefined()
	})

	itDb("an enabled demo channel is still not offered when demo mode is off", async () => {
		await setChannel("linkbiz", "demo-linkbiz", true)
		const { registry } = service(false)
		const channels = new PaymentChannelService(
			audit as unknown as AuditService,
			registry,
			{} as ChangeApprovalService
		)
		expect(await channels.findUsable("linkbiz")).toBeUndefined()
	})

	itDb("turning demo mode back on restores the channels", async () => {
		await service(true).sync.sync(true)
		await service(false).sync.sync(false)

		const changes = await service(true).sync.sync(true)
		expect(changes).toHaveLength(4)
		expect((await rows()).gcash).toMatchObject({ providerCode: "demo-gcash", isEnabled: true })
	})

	itDb("onApplicationBootstrap follows env.DEMO_MODE", async () => {
		const { sync } = service(true)
		await sync.onApplicationBootstrap()
		expect((await rows()).card).toMatchObject({ providerCode: "demo-card", isEnabled: true })

		const off = service(false)
		await off.sync.onApplicationBootstrap()
		expect((await rows()).card).toMatchObject({ providerCode: "demo-card", isEnabled: false })
	})
})
