import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm"

import type { AccountDeletionInfo, DeleteAccountResult } from "@repo/contracts"
import {
	accounts,
	bookings,
	deviceTokens,
	refundRequests,
	sessions,
	twoFactors,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { placeholderEmail } from "@/common/users/placeholder-email"

import { AUDIT_DOMAIN_ACCOUNT } from "./me-profile.service"

/** What screens show for an account that was deleted (AUTH-5). */
export const DELETED_USER_NAME = "Deleted user"

/** An account without a password must have signed in this recently to delete itself. */
export const RECENT_SIGN_IN_MINUTES = 10

const ACTIVE_BOOKING_STATUSES = [
	"pending_approval",
	"pending_payment",
	"paid",
	"refund_requested",
] as const
const OPEN_REFUND_STATUSES = ["requested", "approved"] as const

/**
 * AUTH-5: a client deletes their own account (Sir Sean, 2 Dec 2026). Sign-in is
 * disabled and personal details are removed; bookings, payments, receipts and
 * documents stay, so the holder shows as "Deleted user". How long those records
 * are kept is BOQ's retention decision (same as OPS-4).
 */
@Injectable()
export class MeAccountService {
	constructor(private readonly auditService: AuditService) {}

	/** True when the account signs in with a password (not only SMS codes). */
	async hasPassword(userId: string): Promise<boolean> {
		const [row] = await db
			.select({ userId: accounts.userId })
			.from(accounts)
			.where(
				and(
					eq(accounts.userId, userId),
					eq(accounts.providerId, "credential"),
					isNotNull(accounts.password)
				)
			)
			.limit(1)
		return !!row
	}

	/** What the Delete account screen needs (AUTH-5). */
	async deletionInfo(userId: string): Promise<AccountDeletionInfo> {
		const [user] = await db
			.select({ accountType: users.accountType })
			.from(users)
			.where(and(eq(users.id, userId), isNull(users.deletedAt)))
		return {
			allowed: user?.accountType === "client",
			hasPassword: await this.hasPassword(userId),
			recentSignInMinutes: RECENT_SIGN_IN_MINUTES,
		}
	}

	async deleteOwnAccount(userId: string): Promise<DeleteAccountResult> {
		await db.transaction(async tx => {
			const [current] = await tx
				.select({ id: users.id, accountType: users.accountType })
				.from(users)
				.where(and(eq(users.id, userId), isNull(users.deletedAt)))
			if (!current) throw new ORPCError("NOT_FOUND", { message: "Account not found" })
			if (current.accountType !== "client") {
				throw new ORPCError("FORBIDDEN", {
					message: "Staff accounts are removed by an administrator",
				})
			}

			const [active] = await tx
				.select({ id: bookings.id })
				.from(bookings)
				.where(
					and(eq(bookings.clientId, userId), inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]))
				)
				.limit(1)
			if (active) {
				throw new ORPCError("CONFLICT", {
					message:
						"You still have an active booking. Finish or cancel it before deleting your account.",
				})
			}

			const [openRefund] = await tx
				.select({ id: refundRequests.id })
				.from(refundRequests)
				.innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
				.where(
					and(
						eq(bookings.clientId, userId),
						inArray(refundRequests.status, [...OPEN_REFUND_STATUSES])
					)
				)
				.limit(1)
			if (openRefund) {
				throw new ORPCError("CONFLICT", {
					message:
						"You have a refund request in progress. Wait until it is settled before deleting your account.",
				})
			}

			const now = new Date()
			await tx
				.update(users)
				.set({
					name: DELETED_USER_NAME,
					email: placeholderEmail(userId),
					emailVerified: false,
					image: null,
					mobile: null,
					mobileVerifiedAt: null,
					smsNotificationsEnabled: false,
					mfaOtpChannel: "email",
					birthDate: null,
					nationality: null,
					gender: null,
					twoFactorEnabled: false,
					disabledAt: now,
					deletedAt: now,
					updatedAt: now,
				})
				.where(eq(users.id, userId))

			// Sign out everywhere and remove every way back in.
			await tx.delete(sessions).where(eq(sessions.userId, userId))
			await tx.delete(accounts).where(eq(accounts.userId, userId))
			await tx.delete(twoFactors).where(eq(twoFactors.userId, userId))
			await tx.delete(deviceTokens).where(eq(deviceTokens.userId, userId))

			// Same transaction: the audit log lock must not be taken twice.
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_ACCOUNT,
					action: "account.deleted",
					actorId: userId,
					targetType: "user",
					targetId: userId,
					oldValue: { status: "active" },
					newValue: { status: "deleted" },
				},
				tx
			)
		})
		return { deleted: true }
	}
}
