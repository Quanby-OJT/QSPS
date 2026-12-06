import { isDemoModeValue } from "@repo/contracts/demo-mode"

/**
 * Boot guards for the database seeder.
 *
 * The seeder provisions a pre-verified Admin account. Historically it used a
 * fixed password, printed it, reset it on every re-run, and had no environment
 * guard — a known-credential Admin one command away from any database,
 * production included.
 *
 * Fail-closed boot: these checks run BEFORE any write and
 * throw, so `seed.ts` exits non-zero rather than relying on operator care.
 *
 * Pure functions, no DB access — directly unit-testable.
 */

/** Hosts treated as developer machines / local Compose services. */
export const LOCAL_DATABASE_HOSTS = [
	"localhost",
	"127.0.0.1",
	"::1",
	"[::1]",
	"host.docker.internal",
	// Compose service names used by the bundled local stack.
	"postgres",
	"db",
	"database",
] as const

/** CLI flag that opts in to overwriting existing seed passwords. */
export const FORCE_PASSWORD_FLAG = "--force-password"

/** Env var that deliberately permits seeding a non-local (but non-production) DB. */
export const ALLOW_REMOTE_SEED_ENV = "ALLOW_REMOTE_SEED"

/** Thrown when the seeder refuses to run. Carries an operator-actionable message. */
export class SeedRefusedError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "SeedRefusedError"
	}
}

/**
 * True when the connection string points at a local development database.
 *
 * Fails closed: anything unparseable is treated as non-local.
 */
export function isLocalDatabaseUrl(databaseUrl: string): boolean {
	let hostname: string
	try {
		hostname = new URL(databaseUrl).hostname
	} catch {
		return false
	}

	if (!hostname) return false

	const normalized = hostname.toLowerCase()
	return (LOCAL_DATABASE_HOSTS as readonly string[]).includes(normalized)
}

/** Env var for the demo switch (RON-290). Read here so `@repo/db` never imports the backend. */
export const DEMO_MODE_ENV = "DEMO_MODE"

/**
 * The one DEMO_MODE rule shared by every reader: on when the value is `true`
 * or `1` (case ignored, surrounding spaces ignored), off for anything else.
 * Delegates to `isDemoModeValue` in `@repo/contracts`, which the backend and
 * the auth package use too.
 */
export function isDemoMode(value: string | undefined): boolean {
	return isDemoModeValue(value)
}

/** Printed (to stderr) when a demo environment seeds with NODE_ENV=production. */
export const DEMO_PRODUCTION_WARNING =
	"WARNING: seeding with NODE_ENV=production because DEMO_MODE=true. This database will hold demo accounts and dummy data. Never do this on a real production go-live."

/**
 * Refuse to seed production — or any database that is not obviously local —
 * before a single row is written.
 *
 * A demo environment runs with `NODE_ENV=production` and `DEMO_MODE=true`
 * (decision 4, 5 Dec 2026): that combination is allowed and returns a warning
 * the caller must print. Production without DEMO_MODE is always refused.
 *
 * @throws {SeedRefusedError}
 */
export function assertSeedAllowed(input: {
	nodeEnv: string | undefined
	databaseUrl: string
	allowRemote?: boolean
	demoMode?: boolean
}): { warnings: string[] } {
	const warnings: string[] = []
	if (input.nodeEnv === "production") {
		if (!input.demoMode) {
			throw new SeedRefusedError(
				"Refusing to seed: NODE_ENV=production. The seeder provisions a privileged Admin account and must never run against a production database. (A demo environment sets DEMO_MODE=true.)"
			)
		}
		warnings.push(DEMO_PRODUCTION_WARNING)
	}

	if (!isLocalDatabaseUrl(input.databaseUrl) && !input.allowRemote) {
		throw new SeedRefusedError(
			`Refusing to seed: DATABASE_URL does not point at a local database (expected one of ${LOCAL_DATABASE_HOSTS.join(", ")}). ` +
				`If this really is a disposable non-production database, re-run with ${ALLOW_REMOTE_SEED_ENV}=true.`
		)
	}

	return { warnings }
}

/**
 * RON-282 (Ronnie, Dec 2026): the documented default password of every seeded
 * account when no password variable is set. Publicly known on purpose: it is a
 * development and demo convenience, never a secret. Set SEED_DEFAULT_PASSWORD
 * (or SEED_ADMIN_PASSWORD for the admin) to use another one.
 */
export const DEFAULT_SEED_PASSWORD = "password123"

/** Printed (stdout) whenever a run falls back to {@link DEFAULT_SEED_PASSWORD}. */
export const DEFAULT_SEED_PASSWORD_NOTICE = `Seed accounts use the default password "${DEFAULT_SEED_PASSWORD}" (set SEED_DEFAULT_PASSWORD to change it).`

/** Printed (stderr) when a production-mode demo falls back to the default password. */
export const DEMO_PUBLIC_PASSWORD_WARNING =
	`WARNING: NODE_ENV=production with DEMO_MODE=true and no password variable set: every demo account has the PUBLICLY KNOWN password "${DEFAULT_SEED_PASSWORD}". ` +
	"Anyone who can reach this environment can sign in as any role, including Super Admin. Set SEED_DEFAULT_PASSWORD (and SEED_ADMIN_PASSWORD) for any demo others can reach."

/**
 * Resolve the password used for seeded credential accounts: the first
 * non-blank candidate (operator-supplied, used as-is and never printed),
 * otherwise {@link DEFAULT_SEED_PASSWORD}.
 *
 * seed.ts (admin): SEED_ADMIN_PASSWORD, then SEED_DEFAULT_PASSWORD.
 * Demo seed (every other account): SEED_DEFAULT_PASSWORD.
 */
export function resolveSeedPassword(...candidates: Array<string | undefined>): {
	password: string
	usedDefault: boolean
} {
	for (const candidate of candidates) {
		const supplied = candidate?.trim()
		if (supplied) return { password: supplied, usedDefault: false }
	}
	return { password: DEFAULT_SEED_PASSWORD, usedDefault: true }
}

/**
 * What to print about the password: the default-password notice (stdout) when
 * the default is used, plus the loud warning (stderr) when that happens in a
 * production-mode demo.
 */
export function seedPasswordNotices(input: {
	usedDefault: boolean
	nodeEnv: string | undefined
	demoMode: boolean
}): { info: string[]; warnings: string[] } {
	if (!input.usedDefault) return { info: [], warnings: [] }
	const productionDemo = input.nodeEnv === "production" && input.demoMode
	return {
		info: [DEFAULT_SEED_PASSWORD_NOTICE],
		warnings: productionDemo ? [DEMO_PUBLIC_PASSWORD_WARNING] : [],
	}
}

/** True when the operator explicitly asked to overwrite existing seed passwords. */
export function hasForcePasswordFlag(argv: readonly string[]): boolean {
	return argv.includes(FORCE_PASSWORD_FLAG)
}

/**
 * Decide whether a seeded credential account's password may be written.
 *
 * Re-running the seeder must never silently rotate a credential that already
 * exists — only `--force-password` does that. Brand-new accounts always get the
 * resolved password, otherwise they would have none at all.
 */
export function shouldWritePassword(input: {
	accountExists: boolean
	forcePassword: boolean
}): boolean {
	return !input.accountExists || input.forcePassword
}
