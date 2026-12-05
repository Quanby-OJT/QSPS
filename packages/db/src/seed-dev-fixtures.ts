/* eslint-disable no-console -- CLI entrypoint: stdout/stderr is this script's only UI. */
import "dotenv/config"

import { randomBytes, scryptSync } from "node:crypto"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { eq, inArray } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import {
	accounts,
	locations,
	permissions,
	rolePermissions,
	roles,
	schema,
	userRoles,
	users,
	userScopes,
} from "./schema.js"
import {
	ALLOW_REMOTE_SEED_ENV,
	assertSeedAllowed,
	FORCE_PASSWORD_FLAG,
	hasForcePasswordFlag,
	resolveSeedPassword,
	SeedRefusedError,
} from "./seed-guard.js"

/**
 * RON-257 (R036, R048): development-only fixtures, opt-in.
 *
 * The RPT-4 Location Scope test account used to be created by every
 * `pnpm db:seed`, so it reached shared databases. It now lives here and runs
 * only through `pnpm db:seed:dev-fixtures`, after `pnpm db:seed`.
 *
 * Refused for NODE_ENV=production and NODE_ENV=staging, and for any non-local
 * database (same rule as db:seed). Idempotent: re-running leaves one role,
 * one user and one Scope row. An existing password is kept unless
 * --force-password is passed.
 */

export const RPT4_SCOPE_TEST_ROLE = "RPT-4 Scope Test Staff"
export const RPT4_SCOPE_TEST_USER_ID = "seed-user-rpt4-scope-staff"
export const RPT4_SCOPE_TEST_EMAIL = "scope-staff@qsps.local"
/** BOQ Bacolod: the one Location the fixture's Scope covers. */
export const RPT4_SCOPE_LOCATION_CODE = "BCD"
export const RPT4_SCOPE_PERMISSIONS = ["reports.transactions:read", "bookings.all:read"] as const

const RPT4_ROLE_DESCRIPTION =
	"Development-only staff role for verifying transaction-monitor Location Scope."

/** NODE_ENV values the fixtures never run in. */
const REFUSED_NODE_ENVS = new Set(["production", "staging"])

export interface DevFixturesPlan {
	databaseUrl: string
	password: string
	passwordGenerated: boolean
	forcePassword: boolean
}

/**
 * Check every refusal before any connection is opened.
 *
 * @throws {SeedRefusedError} production, staging, or a non-local database
 */
export function prepareDevFixtures(
	env: NodeJS.ProcessEnv,
	argv: readonly string[]
): DevFixturesPlan {
	const databaseUrl = env.DATABASE_URL
	if (!databaseUrl) {
		throw new Error("DATABASE_URL environment variable is not set")
	}

	const nodeEnv = env.NODE_ENV?.trim().toLowerCase()
	if (nodeEnv && REFUSED_NODE_ENVS.has(nodeEnv)) {
		throw new SeedRefusedError(
			`Refusing to seed dev fixtures: NODE_ENV=${nodeEnv}. The RPT-4 test account is for local development only.`
		)
	}

	assertSeedAllowed({
		nodeEnv: env.NODE_ENV,
		databaseUrl,
		allowRemote: env[ALLOW_REMOTE_SEED_ENV] === "true",
	})

	const { password, generated } = resolveSeedPassword(env.SEED_ADMIN_PASSWORD)
	return {
		databaseUrl,
		password,
		passwordGenerated: generated,
		forcePassword: hasForcePasswordFlag(argv),
	}
}

/** Same scrypt encoding as `hashPassword` in seed.ts (and Better Auth). */
function hashPassword(password: string): string {
	const saltHex = randomBytes(16).toString("hex")
	const key = scryptSync(password.normalize("NFKC"), saltHex, 64, {
		N: 16384,
		r: 16,
		p: 1,
		maxmem: 128 * 16384 * 16 * 2,
	})
	return `${saltHex}:${key.toString("hex")}`
}

async function seedDevFixtures() {
	const plan = prepareDevFixtures(process.env, process.argv.slice(2))
	const pool = new Pool({ connectionString: plan.databaseUrl })
	const db = drizzle({ client: pool, schema })
	const now = new Date()
	let passwordWritten = false

	try {
		await db.transaction(async tx => {
			const [bacolod] = await tx
				.select({ id: locations.id })
				.from(locations)
				.where(eq(locations.code, RPT4_SCOPE_LOCATION_CODE))
				.limit(1)
			if (!bacolod) {
				throw new Error(
					`Cannot seed the RPT-4 scoped staff account: expected BOQ Location code ${RPT4_SCOPE_LOCATION_CODE} (Bacolod). Run pnpm db:migrate first.`
				)
			}

			await tx
				.insert(users)
				.values({
					id: RPT4_SCOPE_TEST_USER_ID,
					name: "RPT-4 Scope Test Staff",
					email: RPT4_SCOPE_TEST_EMAIL,
					emailVerified: true,
					accountType: "staff",
					image: null,
					createdAt: now,
					updatedAt: now,
				})
				.onConflictDoUpdate({
					target: users.id,
					set: {
						name: "RPT-4 Scope Test Staff",
						email: RPT4_SCOPE_TEST_EMAIL,
						emailVerified: true,
						accountType: "staff",
						updatedAt: now,
					},
				})

			const [existingAccount] = await tx
				.select({ id: accounts.id })
				.from(accounts)
				.where(eq(accounts.userId, RPT4_SCOPE_TEST_USER_ID))
				.limit(1)
			if (!existingAccount || plan.forcePassword) {
				await tx
					.insert(accounts)
					.values({
						providerId: "credential",
						accountId: RPT4_SCOPE_TEST_USER_ID,
						userId: RPT4_SCOPE_TEST_USER_ID,
						password: hashPassword(plan.password),
						createdAt: now,
						updatedAt: now,
					})
					.onConflictDoUpdate({
						target: [accounts.providerId, accounts.accountId],
						set: { password: hashPassword(plan.password), updatedAt: now },
					})
				passwordWritten = true
			}

			await tx
				.insert(roles)
				.values({
					name: RPT4_SCOPE_TEST_ROLE,
					description: RPT4_ROLE_DESCRIPTION,
					createdAt: now,
					updatedAt: now,
				})
				.onConflictDoUpdate({
					target: roles.name,
					set: { description: RPT4_ROLE_DESCRIPTION, updatedAt: now },
				})
			const [role] = await tx
				.select({ id: roles.id })
				.from(roles)
				.where(eq(roles.name, RPT4_SCOPE_TEST_ROLE))
			if (!role) throw new Error(`Role "${RPT4_SCOPE_TEST_ROLE}" could not be created`)

			// Exactly these grants, whatever the role held before.
			await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, role.id))
			const grants = await tx
				.select({ id: permissions.id })
				.from(permissions)
				.where(inArray(permissions.name, [...RPT4_SCOPE_PERMISSIONS]))
			if (grants.length !== RPT4_SCOPE_PERMISSIONS.length) {
				throw new Error(
					`Missing permissions ${RPT4_SCOPE_PERMISSIONS.join(", ")}. Run pnpm db:seed (or db:migrate) first.`
				)
			}
			for (const grant of grants) {
				await tx
					.insert(rolePermissions)
					.values({ roleId: role.id, permissionId: grant.id })
					.onConflictDoNothing()
			}

			await tx
				.insert(userRoles)
				.values({ userId: RPT4_SCOPE_TEST_USER_ID, roleId: role.id })
				.onConflictDoNothing()

			await tx.delete(userScopes).where(eq(userScopes.userId, RPT4_SCOPE_TEST_USER_ID))
			await tx.insert(userScopes).values({
				userId: RPT4_SCOPE_TEST_USER_ID,
				serviceCategoryId: null,
				locationId: bacolod.id,
				createdAt: now,
				updatedAt: now,
			})
		})

		const credentialNote = !passwordWritten
			? `Existing password left untouched (re-run with ${FORCE_PASSWORD_FLAG} to reset it).`
			: plan.passwordGenerated
				? `Generated password (shown once, not stored anywhere): ${plan.password}`
				: "Password taken from SEED_ADMIN_PASSWORD (not printed)."
		console.log(
			`Dev fixtures ready: role "${RPT4_SCOPE_TEST_ROLE}" and ${RPT4_SCOPE_TEST_EMAIL} scoped to ${RPT4_SCOPE_LOCATION_CODE}.\n${credentialNote}`
		)
	} finally {
		await pool.end()
	}
}

function isDirectExecution(): boolean {
	const entry = process.argv[1]
	if (!entry) return false
	return import.meta.url === pathToFileURL(path.resolve(entry)).href
}

if (isDirectExecution()) {
	void seedDevFixtures().catch(error => {
		if (error instanceof SeedRefusedError) {
			console.error(error.message)
		} else {
			console.error("Dev fixture seeding failed.")
			console.error(error)
		}
		process.exitCode = 1
	})
}
