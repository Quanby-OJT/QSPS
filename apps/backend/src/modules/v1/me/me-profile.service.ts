import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { eq } from "drizzle-orm"

import {
	PRIVACY_NOTICE_VERSION,
	privacyConsentRequired,
	type AcceptPrivacyNoticeInput,
	type ClientProfile,
	type UpdateClientProfileInput,
} from "@repo/contracts"
import { users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { displayEmail } from "@/common/users/placeholder-email"

/** Audit domain for a user's own account changes (AUTH-1). */
export const AUDIT_DOMAIN_ACCOUNT = "account"

/** Audit domain and actions for a user's own profile changes (RON-295). */
export const AUDIT_DOMAIN_USERS = "users"
export const PROFILE_UPDATE_ACTION = "user.profile.update"
/** The first save, which completes the profile and opens the portal (AUTH-1). */
export const PROFILE_COMPLETE_ACTION = "user.profile.complete"

const profileColumns = {
	name: users.name,
	email: users.email,
	mobile: users.mobile,
	birthDate: users.birthDate,
	nationality: users.nationality,
	gender: users.gender,
	profileCompletedAt: users.profileCompletedAt,
	privacyNoticeVersion: users.privacyNoticeVersion,
}

/**
 * The only columns a user may change on their own profile. Everything else
 * (email, role, status, ids) is ignored here even if it reaches the service;
 * the contract already refuses such keys with 400.
 */
const EDITABLE_FIELDS = ["name", "mobile", "birthDate", "nationality", "gender"] as const
type EditableField = (typeof EDITABLE_FIELDS)[number]

/**
 * The editable fields this save changes, with their saved and new values.
 * A field left out (only `mobile` may be) or sent unchanged is not a change.
 */
export function profileChanges(
	current: Record<EditableField, string | null>,
	input: UpdateClientProfileInput
): {
	before: Partial<Record<EditableField, string | null>>
	after: Partial<Record<EditableField, string>>
} {
	const before: Partial<Record<EditableField, string | null>> = {}
	const after: Partial<Record<EditableField, string>> = {}
	for (const field of EDITABLE_FIELDS) {
		const next = input[field]
		if (next === undefined || next === current[field]) continue
		before[field] = current[field]
		after[field] = next
	}
	return { before, after }
}

type ProfileRow = {
	name: string
	email: string
	mobile: string | null
	birthDate: string | null
	nationality: string | null
	gender: string | null
	profileCompletedAt: Date | null
	privacyNoticeVersion: string | null
}

function toProfile({ privacyNoticeVersion, email, ...row }: ProfileRow): ClientProfile {
	return {
		...row,
		// A mobile-only walk-in account's placeholder is never shown (PRC-2b).
		email: displayEmail(email),
		isComplete: row.profileCompletedAt !== null,
		privacyConsentRequired: privacyConsentRequired(privacyNoticeVersion, PRIVACY_NOTICE_VERSION),
	}
}

/**
 * The signed-in user's own profile (AUTH-1).
 *
 * `profileCompletedAt` is set the first time every field is saved and never
 * cleared afterwards: it is the gate the web checks before opening the portal.
 */
@Injectable()
export class MeProfileService {
	constructor(private readonly auditService: AuditService) {}

	async getProfile(userId: string): Promise<ClientProfile> {
		const [row] = await db.select(profileColumns).from(users).where(eq(users.id, userId))
		if (!row) throw new ORPCError("NOT_FOUND", { message: "Account not found" })
		return toProfile(row)
	}

	/**
	 * Save the signed-in user's own profile (AUTH-1, RON-295). `userId` always
	 * comes from the session, never from the request body, so a user can only
	 * change their own row.
	 *
	 * The profile and its audit entry are saved in one transaction, so a change
	 * can never commit unrecorded. The entry holds the changed fields only,
	 * before and after (TOR R046); IP address and device are added by
	 * AuditService. A save that changes nothing writes nothing, not even an
	 * audit entry, once the profile is complete.
	 */
	async updateProfile(userId: string, input: UpdateClientProfileInput): Promise<ClientProfile> {
		return db.transaction(async tx => {
			const [locked] = await tx
				.select({
					...profileColumns,
					mfaOtpChannel: users.mfaOtpChannel,
					accountType: users.accountType,
				})
				.from(users)
				.where(eq(users.id, userId))
				.for("update")
			if (!locked) throw new ORPCError("NOT_FOUND", { message: "Account not found" })
			const { mfaOtpChannel, accountType, ...current } = locked

			const completing = current.profileCompletedAt === null
			// A client needs a mobile number to enter the portal (AUTH-1); staff
			// are not held at that gate, so they may save their details without one.
			if (completing && accountType === "client" && !(input.mobile ?? current.mobile)) {
				throw new ORPCError("BAD_REQUEST", { message: "Mobile number is required" })
			}

			const { before, after } = profileChanges(current, input)
			if (!completing && Object.keys(after).length === 0) return toProfile(current)

			const mobileChanged = "mobile" in after
			if (mobileChanged && mfaOtpChannel === "sms")
				throw new ORPCError("CONFLICT", {
					message:
						"Switch sign-in codes to email in Account settings before changing your mobile number.",
				})
			const now = new Date()
			const [row] = await tx
				.update(users)
				.set({
					...after,
					...(mobileChanged ? { mobileVerifiedAt: null, smsNotificationsEnabled: false } : {}),
					updatedAt: now,
					profileCompletedAt: current.profileCompletedAt ?? now,
				})
				.where(eq(users.id, userId))
				.returning(profileColumns)
			if (!row) throw new ORPCError("NOT_FOUND", { message: "Account not found" })

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_USERS,
					action: completing ? PROFILE_COMPLETE_ACTION : PROFILE_UPDATE_ACTION,
					actorId: userId,
					targetType: "user",
					targetId: userId,
					oldValue: before,
					newValue: after,
				},
				tx
			)

			return toProfile(row)
		})
	}

	/**
	 * PRC-2b: the user accepts the Privacy Notice now shown, because they had no
	 * consent on record or an older version. Saved with its audit entry in one
	 * transaction; the entry holds the versions, no personal data.
	 */
	async acceptPrivacyNotice(
		userId: string,
		input: AcceptPrivacyNoticeInput,
		now: Date = new Date()
	): Promise<ClientProfile> {
		if (input.privacyNoticeVersion !== PRIVACY_NOTICE_VERSION) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Please read and accept the current Privacy Notice",
			})
		}
		return db.transaction(async tx => {
			const [current] = await tx
				.select({ privacyNoticeVersion: users.privacyNoticeVersion })
				.from(users)
				.where(eq(users.id, userId))
				.for("update")
			if (!current) throw new ORPCError("NOT_FOUND", { message: "Account not found" })

			const [row] = await tx
				.update(users)
				.set({
					privacyNoticeVersion: input.privacyNoticeVersion,
					privacyAcceptedAt: now,
					updatedAt: now,
				})
				.where(eq(users.id, userId))
				.returning(profileColumns)
			if (!row) throw new ORPCError("NOT_FOUND", { message: "Account not found" })

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_ACCOUNT,
					action: "privacy_notice.accept",
					actorId: userId,
					targetType: "user",
					targetId: userId,
					oldValue: { privacyNoticeVersion: current.privacyNoticeVersion },
					newValue: { privacyNoticeVersion: input.privacyNoticeVersion },
				},
				tx
			)

			return toProfile(row)
		})
	}
}
