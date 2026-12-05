import {
	ALLOW_REMOTE_SEED_ENV,
	assertSeedAllowed,
	DEMO_MODE_ENV,
	hasForcePasswordFlag,
	isDemoMode,
} from "../seed-guard.js"

/**
 * RON-280: everything the demo seed reads from the environment, resolved and
 * checked before any database connection is opened. Pure: no DB, no I/O, so
 * the refusal paths are unit-tested (seed/demo-env.spec.ts).
 */

/** Password given to every seeded account. Never printed, never defaulted. */
export const SEED_DEFAULT_PASSWORD_ENV = "SEED_DEFAULT_PASSWORD"

/** Fallback when SEED_DEFAULT_PASSWORD is unset: the base seed's admin password. */
export const SEED_ADMIN_PASSWORD_ENV = "SEED_ADMIN_PASSWORD"

/** The legacy switch for the fake gateway (apps/backend env.config.ts). */
export const PAYMENT_FAKE_ENABLED_ENV = "PAYMENT_FAKE_ENABLED"

export class SeedPasswordMissingError extends Error {
	constructor() {
		super(
			`Refusing to seed demo data: neither ${SEED_DEFAULT_PASSWORD_ENV} nor ${SEED_ADMIN_PASSWORD_ENV} is set. There is no default password, and nothing was written.`
		)
		this.name = "SeedPasswordMissingError"
	}
}

export interface DemoSeedPlan {
	databaseUrl: string
	/** DEMO_MODE=true: simulators on, linkbiz demo channel enabled. */
	demoMode: boolean
	/** DEMO_MODE=true or the legacy PAYMENT_FAKE_ENABLED=true: gateway channels use the fake provider. */
	fakeGateway: boolean
	password: string
	forcePassword: boolean
	/** Printed by the caller (stderr) before anything else happens. */
	warnings: string[]
}

/**
 * Resolve and check the demo seed's settings.
 *
 * @throws {SeedRefusedError} NODE_ENV=production without DEMO_MODE, or a non-local database
 * @throws {SeedPasswordMissingError} SEED_DEFAULT_PASSWORD (and SEED_ADMIN_PASSWORD) unset or blank
 */
export function prepareDemoSeed(env: NodeJS.ProcessEnv, argv: readonly string[]): DemoSeedPlan {
	const databaseUrl = env.DATABASE_URL
	if (!databaseUrl) {
		throw new Error("DATABASE_URL environment variable is not set")
	}

	const demoMode = isDemoMode(env[DEMO_MODE_ENV])
	const { warnings } = assertSeedAllowed({
		nodeEnv: env.NODE_ENV,
		databaseUrl,
		allowRemote: env[ALLOW_REMOTE_SEED_ENV] === "true",
		demoMode,
	})

	const password = env[SEED_DEFAULT_PASSWORD_ENV]?.trim() || env[SEED_ADMIN_PASSWORD_ENV]?.trim()
	if (!password) throw new SeedPasswordMissingError()

	return {
		databaseUrl,
		demoMode,
		fakeGateway: demoMode || isDemoMode(env[PAYMENT_FAKE_ENABLED_ENV]),
		password,
		forcePassword: hasForcePasswordFlag(argv),
		warnings,
	}
}
