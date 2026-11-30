import { Injectable } from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { eq, or, sql } from "drizzle-orm"

import { roles, userRoles, users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { placeholderEmail } from "@/common/users/placeholder-email"

import {
	mobileKeyOf,
	type DbTx,
	type LegacyImportOutcome,
	type LegacyUserInput,
} from "./import-rules"

const AUDIT_DOMAIN_MIGRATION = "migration"
const CLIENT_ROLE = "Client"

/** A legacy client held for a manual decision instead of being written or merged (MIG-2). */
export class LegacyUserReviewError extends Error {}

/**
 * MIG-2: writes one legacy client account inside the import job's
 * transaction, matched on legacy_id; one already imported is left unchanged.
 *
 * The account has no password: no hash from the legacy system is read or
 * stored. It gets the Client role and `must_reset_password`, and the client
 * claims it through the emailed set-password link. An email or mobile number
 * that already belongs to a QSPS account is never merged: the row is held for
 * review (LegacyUserReviewError).
 */
@Injectable()
export class LegacyUsersService {
	constructor(private readonly auditService: AuditService) {}

	async importLegacy(
		tx: DbTx,
		input: LegacyUserInput,
		actorId: string | null
	): Promise<LegacyImportOutcome> {
		const [existing] = await tx
			.select({ id: users.id })
			.from(users)
			.where(eq(users.legacyId, input.legacyId))
		if (existing) return { outcome: "skipped", targetId: existing.id }

		const key = input.mobile ? mobileKeyOf(input.mobile) : null
		const [clash] = await tx
			.select({ email: users.email })
			.from(users)
			.where(
				or(
					...(input.email ? [sql`lower(${users.email}) = ${input.email}`] : []),
					...(key
						? [
								sql`right(regexp_replace(coalesce(${users.mobile}, ''), '[^0-9]', '', 'g'), 10) = ${key}`,
							]
						: [])
				)
			)
			.limit(1)
		if (clash) {
			throw new LegacyUserReviewError(
				input.email !== null && clash.email.toLowerCase() === input.email
					? "Email belongs to an existing QSPS account"
					: "Mobile number belongs to an existing QSPS account"
			)
		}

		const [clientRole] = await tx
			.select({ id: roles.id })
			.from(roles)
			.where(eq(roles.name, CLIENT_ROLE))
			.limit(1)
		if (!clientRole) throw new Error("The Client role is missing")

		const id = randomUUID()
		const now = new Date()
		const [user] = await tx
			.insert(users)
			.values({
				id,
				name: input.name,
				// Better Auth needs an email; a mobile-only client gets the PRC-2b placeholder.
				email: input.email ?? placeholderEmail(id),
				emailVerified: input.emailVerified,
				accountType: "client",
				mustResetPassword: true,
				mobile: input.mobile,
				birthDate: input.birthDate,
				gender: input.gender,
				nationality: input.nationality,
				legacyId: input.legacyId,
				// Profile and Privacy Notice stay open: the client completes and accepts them at first sign-in.
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoNothing()
			.returning({ id: users.id })
		if (!user) throw new LegacyUserReviewError("Email belongs to an existing QSPS account")
		await tx.insert(userRoles).values({ userId: user.id, roleId: clientRole.id })

		// No personal data (name, email, mobile, birth date) in audit values.
		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_MIGRATION,
				action: "user.import",
				actorId,
				targetType: "user",
				targetId: user.id,
				oldValue: null,
				newValue: {
					accountType: "client",
					legacyId: input.legacyId,
					roles: [CLIENT_ROLE],
					mustResetPassword: true,
					hasEmail: input.email !== null,
					emailVerified: input.emailVerified,
					hasMobile: input.mobile !== null,
				},
			},
			tx
		)
		return { outcome: "imported", targetId: user.id }
	}
}
