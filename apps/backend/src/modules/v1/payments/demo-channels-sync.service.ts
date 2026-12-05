import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common"
import { eq, like } from "drizzle-orm"

import { paymentChannels } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"

import { PaymentProviderRegistry } from "./providers/provider-registry"

const DEMO_PROVIDER_PREFIX = "demo-"
/** System actions are audited under the job that made them (AuditEvent.domain). */
const AUDIT_DOMAIN = "payments.demo-channel-sync"

type ChannelRow = typeof paymentChannels.$inferSelect

/** What changed on one channel, for the startup log and the tests. */
export interface DemoChannelChange {
	code: string
	providerCode: string | null
	isEnabled: boolean
}

function auditedValues(row: Pick<ChannelRow, "providerCode" | "isEnabled">) {
	return { providerCode: row.providerCode, isEnabled: row.isEnabled }
}

/**
 * RON-285 / RON-286: keeps the seeded payment channels in step with the demo
 * switch, once at startup.
 *
 * DEMO_MODE on: each channel whose code matches a demo gateway's brand
 * (`gcash`, `maya`, `card`, `linkbiz`) and that has no provider yet, or a demo
 * one, is pointed at that gateway (`demo-gcash`, ...) and enabled. A channel
 * an administrator already pointed at a real gateway, or at `fake`, is left
 * alone.
 *
 * DEMO_MODE off: every enabled channel still pointing at a `demo-*` gateway is
 * disabled. Its provider code is kept, so turning demo mode back on restores
 * it. Such a channel is not offered either way (its provider is not
 * registered); disabling it keeps the settings screen honest.
 *
 * Each change is written to the audit log as a system action (no actor). It
 * bypasses change approval (ADM-10) on purpose: it follows the deployment's
 * switch, not a person's request.
 */
@Injectable()
export class DemoChannelsSyncService implements OnApplicationBootstrap {
	private readonly logger = new Logger(DemoChannelsSyncService.name)

	constructor(
		private readonly auditService: AuditService,
		private readonly providers: PaymentProviderRegistry
	) {}

	async onApplicationBootstrap(): Promise<void> {
		try {
			const changes = await this.sync(env.DEMO_MODE)
			for (const change of changes) {
				this.logger.log(
					`Demo channel sync: ${change.code} -> ${change.providerCode ?? "no provider"}, ${change.isEnabled ? "enabled" : "disabled"}`
				)
			}
		} catch (error) {
			// A failed sync must not stop the API: channels keep their saved settings.
			this.logger.error(
				`Demo channel sync failed: ${error instanceof Error ? error.message : String(error)}`
			)
		}
	}

	/** Apply the rules above. Returns the channels it changed. */
	async sync(demoMode: boolean): Promise<DemoChannelChange[]> {
		return demoMode ? this.linkDemoChannels() : this.disableDemoChannels()
	}

	/** Channel code -> demo provider code, from the registered demo gateways. */
	private demoProviderByChannel(): Map<string, string> {
		const byChannel = new Map<string, string>()
		for (const code of this.providers.onlineCodes()) {
			const provider = this.providers.find(code)
			if (!provider?.simulator || !provider.display || !code.startsWith(DEMO_PROVIDER_PREFIX)) {
				continue
			}
			byChannel.set(provider.display.brand, code)
		}
		return byChannel
	}

	private async linkDemoChannels(): Promise<DemoChannelChange[]> {
		const demoProviders = this.demoProviderByChannel()
		const changes: DemoChannelChange[] = []
		for (const [channelCode, providerCode] of demoProviders) {
			const change = await db.transaction(async tx => {
				const [current] = await tx
					.select()
					.from(paymentChannels)
					.where(eq(paymentChannels.code, channelCode))
					.for("update")
				if (!current) return null
				const free =
					current.providerCode === null || current.providerCode.startsWith(DEMO_PROVIDER_PREFIX)
				if (!free) return null
				if (current.providerCode === providerCode && current.isEnabled) return null

				const [updated] = await tx
					.update(paymentChannels)
					.set({ providerCode, isEnabled: true, updatedAt: new Date() })
					.where(eq(paymentChannels.code, channelCode))
					.returning()
				if (!updated) return null
				await this.auditService.record(
					{
						domain: AUDIT_DOMAIN,
						action: "payment_channel.demo_link",
						actorId: null,
						targetType: "payment_channel",
						targetId: updated.code,
						oldValue: auditedValues(current),
						newValue: auditedValues(updated),
					},
					tx
				)
				return {
					code: updated.code,
					providerCode: updated.providerCode,
					isEnabled: updated.isEnabled,
				}
			})
			if (change) changes.push(change)
		}
		return changes
	}

	private async disableDemoChannels(): Promise<DemoChannelChange[]> {
		return db.transaction(async tx => {
			const rows = await tx
				.select()
				.from(paymentChannels)
				.where(like(paymentChannels.providerCode, `${DEMO_PROVIDER_PREFIX}%`))
				.for("update")
			const changes: DemoChannelChange[] = []
			for (const current of rows) {
				if (!current.isEnabled) continue
				const [updated] = await tx
					.update(paymentChannels)
					.set({ isEnabled: false, updatedAt: new Date() })
					.where(eq(paymentChannels.code, current.code))
					.returning()
				if (!updated) continue
				await this.auditService.record(
					{
						domain: AUDIT_DOMAIN,
						action: "payment_channel.demo_disable",
						actorId: null,
						targetType: "payment_channel",
						targetId: updated.code,
						oldValue: auditedValues(current),
						newValue: auditedValues(updated),
					},
					tx
				)
				changes.push({
					code: updated.code,
					providerCode: updated.providerCode,
					isEnabled: updated.isEnabled,
				})
			}
			return changes
		})
	}
}
