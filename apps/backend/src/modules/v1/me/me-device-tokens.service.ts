import { Injectable } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import type { DevicePlatform } from "@repo/contracts"
import { deviceTokens } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"

/**
 * The phones that receive the signed-in user's push notifications (MOB-5,
 * DOMAIN-MODEL.md `device_tokens`).
 *
 * The token is a delivery address: it is stored, never logged, and never
 * written to the audit trail. Audit entries name the user and the platform.
 */
@Injectable()
export class MeDeviceTokensService {
	constructor(private readonly audit: AuditService) {}

	/**
	 * Saves [token] for [userId]. Registering the same token again only
	 * refreshes it. A token another account registered (a shared phone, a
	 * sign-out that never reached the server) moves to this account, so a push
	 * never reaches the previous account's owner on this phone.
	 */
	async register(userId: string, platform: DevicePlatform, token: string): Promise<{ ok: true }> {
		await db.transaction(async tx => {
			const [current] = await tx
				.select({ userId: deviceTokens.userId, platform: deviceTokens.platform })
				.from(deviceTokens)
				.where(eq(deviceTokens.token, token))
				.for("update")

			const now = new Date()
			await tx
				.insert(deviceTokens)
				.values({ userId, platform, token, createdAt: now, updatedAt: now })
				.onConflictDoUpdate({
					target: deviceTokens.token,
					set: { userId, platform, updatedAt: now },
				})

			if (current?.userId === userId && current.platform === platform) return

			await this.audit.record(
				{
					domain: "account",
					action: "push.device_registered",
					actorId: userId,
					targetType: "user",
					targetId: userId,
					newValue: {
						platform,
						movedFromAnotherAccount: current !== undefined && current.userId !== userId,
					},
				},
				tx
			)
		})
		return { ok: true }
	}

	/**
	 * Removes [token] from [userId] (sign-out, or push turned off). A token
	 * registered to another account is left alone, so one user can never stop
	 * another user's notifications.
	 */
	async remove(userId: string, token: string): Promise<{ ok: true }> {
		await db.transaction(async tx => {
			const removed = await tx
				.delete(deviceTokens)
				.where(and(eq(deviceTokens.token, token), eq(deviceTokens.userId, userId)))
				.returning({ platform: deviceTokens.platform })

			const [row] = removed
			if (!row) return

			await this.audit.record(
				{
					domain: "account",
					action: "push.device_removed",
					actorId: userId,
					targetType: "user",
					targetId: userId,
					oldValue: { platform: row.platform },
				},
				tx
			)
		})
		return { ok: true }
	}
}
