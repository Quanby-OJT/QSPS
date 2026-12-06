import {
	ALLOW_REMOTE_SEED_ENV,
	assertSeedAllowed,
	DEMO_MODE_ENV,
	hasForcePasswordFlag,
	isDemoMode,
	resolveSeedPassword,
	seedPasswordNotices,
} from "../seed-guard.js"

/**
 * RON-280: everything the demo seed reads from the environment, resolved and
 * checked before any database connection is opened. Pure: no DB, no I/O, so
 * the refusal paths are unit-tested (seed/demo-env.spec.ts).
 */

/** Password of every demo account; unset, they get DEFAULT_SEED_PASSWORD ("password123"). Never printed when set. */
export const SEED_DEFAULT_PASSWORD_ENV = "SEED_DEFAULT_PASSWORD"

/** The legacy switch for the fake gateway (apps/backend env.config.ts). */
export const PAYMENT_FAKE_ENABLED_ENV = "PAYMENT_FAKE_ENABLED"

export interface DemoSeedPlan {
	databaseUrl: string
	/** DEMO_MODE=true: simulators on; gcash, maya, card and linkbiz enabled on the demo gateways. */
	demoMode: boolean
	/** DEMO_MODE=true or the legacy PAYMENT_FAKE_ENABLED=true: gateway channels use the fake provider. */
	fakeGateway: boolean
	password: string
	/** True when no variable was set and the documented default is used. */
	passwordIsDefault: boolean
	forcePassword: boolean
	/** Printed by the caller (stderr) before anything else happens. */
	warnings: string[]
	/** Printed by the caller (stdout): the default-password notice, when it applies. */
	notices: string[]
}

/**
 * Resolve and check the demo seed's settings.
 *
 * @throws {SeedRefusedError} NODE_ENV=production without DEMO_MODE, or a non-local database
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

	const { password, usedDefault } = resolveSeedPassword(env[SEED_DEFAULT_PASSWORD_ENV])
	const passwordNotices = seedPasswordNotices({ usedDefault, nodeEnv: env.NODE_ENV, demoMode })

	return {
		databaseUrl,
		demoMode,
		fakeGateway: demoMode || isDemoMode(env[PAYMENT_FAKE_ENABLED_ENV]),
		password,
		passwordIsDefault: usedDefault,
		forcePassword: hasForcePasswordFlag(argv),
		warnings: [...warnings, ...passwordNotices.warnings],
		notices: passwordNotices.info,
	}
}
