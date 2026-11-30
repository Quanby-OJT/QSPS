import { and, eq, isNotNull, isNull, sql } from "drizzle-orm"

import type { createDBClient } from "@repo/db/client"
import { accounts, users } from "@repo/db/schema"

type Database = ReturnType<typeof createDBClient>

/**
 * MIG-2: the address of an imported legacy client who has not claimed the
 * account yet (no password set), or null. Such an account has `legacy_id`,
 * `must_reset_password` and no credential account, because no password hash
 * is ever brought over from the legacy system.
 */
export async function unclaimedLegacyEmail(db: Database, email: string): Promise<string | null> {
	const [user] = await db
		.select({ id: users.id, email: users.email })
		.from(users)
		.where(
			and(
				sql`lower(${users.email}) = ${email.trim().toLowerCase()}`,
				isNotNull(users.legacyId),
				eq(users.accountType, "client"),
				eq(users.mustResetPassword, true),
				isNull(users.disabledAt),
				isNull(users.deletedAt)
			)
		)
		.limit(1)
	if (!user) return null
	const [credential] = await db
		.select({ userId: accounts.userId })
		.from(accounts)
		.where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
		.limit(1)
	return credential ? null : user.email
}
