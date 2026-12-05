import { describe, expect, it } from "vitest"

import { DEMO_MODE_RULE_CASES } from "@repo/contracts/demo-mode"

import {
	ALLOW_REMOTE_SEED_ENV,
	assertSeedAllowed,
	DEFAULT_SEED_PASSWORD,
	DEFAULT_SEED_PASSWORD_NOTICE,
	DEMO_PRODUCTION_WARNING,
	DEMO_PUBLIC_PASSWORD_WARNING,
	FORCE_PASSWORD_FLAG,
	hasForcePasswordFlag,
	isDemoMode,
	isLocalDatabaseUrl,
	resolveSeedPassword,
	seedPasswordNotices,
	SeedRefusedError,
	shouldWritePassword,
} from "./seed-guard.js"

// The seeder provisions a pre-verified Admin. It must refuse
// production before any write, never use a fixed password, and never rotate an
// existing password without an explicit opt-in.

const LOCAL_URL = "postgres://postgres:password@localhost:5432/qsps"
const REMOTE_URL = "postgres://app:hunter2@db.prod.example.com:5432/app"

describe("assertSeedAllowed", () => {
	it("refuses when NODE_ENV is production, even against a local database", () => {
		expect(() => assertSeedAllowed({ nodeEnv: "production", databaseUrl: LOCAL_URL })).toThrow(
			SeedRefusedError
		)
		expect(() => assertSeedAllowed({ nodeEnv: "production", databaseUrl: LOCAL_URL })).toThrow(
			/NODE_ENV=production/
		)
	})

	it("refuses a production-shaped DATABASE_URL even when NODE_ENV is development", () => {
		expect(() => assertSeedAllowed({ nodeEnv: "development", databaseUrl: REMOTE_URL })).toThrow(
			SeedRefusedError
		)
		expect(() => assertSeedAllowed({ nodeEnv: "development", databaseUrl: REMOTE_URL })).toThrow(
			new RegExp(ALLOW_REMOTE_SEED_ENV)
		)
	})

	it("still refuses a remote database in production even with the remote opt-in", () => {
		expect(() =>
			assertSeedAllowed({ nodeEnv: "production", databaseUrl: REMOTE_URL, allowRemote: true })
		).toThrow(SeedRefusedError)
	})

	it("allows a remote non-production database only with the explicit opt-in", () => {
		expect(() =>
			assertSeedAllowed({ nodeEnv: "development", databaseUrl: REMOTE_URL, allowRemote: true })
		).not.toThrow()
	})

	it("allows local development and test runs", () => {
		expect(() =>
			assertSeedAllowed({ nodeEnv: "development", databaseUrl: LOCAL_URL })
		).not.toThrow()
		expect(() => assertSeedAllowed({ nodeEnv: "test", databaseUrl: LOCAL_URL })).not.toThrow()
		expect(() => assertSeedAllowed({ nodeEnv: undefined, databaseUrl: LOCAL_URL })).not.toThrow()
	})
})

describe("assertSeedAllowed with DEMO_MODE (RON-280)", () => {
	it("refuses production when DEMO_MODE is off or unset", () => {
		expect(() =>
			assertSeedAllowed({ nodeEnv: "production", databaseUrl: LOCAL_URL, demoMode: false })
		).toThrow(SeedRefusedError)
	})

	it("warns and continues in production when DEMO_MODE is on", () => {
		const result = assertSeedAllowed({
			nodeEnv: "production",
			databaseUrl: LOCAL_URL,
			demoMode: true,
		})
		expect(result.warnings).toEqual([DEMO_PRODUCTION_WARNING])
	})

	it("still refuses a remote database in a demo production run without the remote opt-in", () => {
		expect(() =>
			assertSeedAllowed({ nodeEnv: "production", databaseUrl: REMOTE_URL, demoMode: true })
		).toThrow(new RegExp(ALLOW_REMOTE_SEED_ENV))
	})

	it("has no warnings outside production", () => {
		expect(
			assertSeedAllowed({ nodeEnv: "development", databaseUrl: LOCAL_URL, demoMode: true }).warnings
		).toEqual([])
	})
})

/** Section 9 item 1: the same shared table every DEMO_MODE reader runs. */
describe("isDemoMode", () => {
	it.each(DEMO_MODE_RULE_CASES.on)("treats %j as on", value => {
		expect(isDemoMode(value)).toBe(true)
	})

	it.each(DEMO_MODE_RULE_CASES.off)("treats %j as off", value => {
		expect(isDemoMode(value)).toBe(false)
	})
})

describe("isLocalDatabaseUrl", () => {
	it.each([
		"postgres://u:p@localhost:5432/db",
		"postgres://u:p@127.0.0.1:5432/db",
		"postgres://u:p@host.docker.internal:5432/db",
		"postgres://u:p@postgres:5432/db",
		"postgresql://u:p@DB:5432/db",
	])("treats %s as local", url => {
		expect(isLocalDatabaseUrl(url)).toBe(true)
	})

	it.each([
		"postgres://u:p@db.prod.example.com:5432/db",
		"postgres://u:p@10.0.4.19:5432/db",
		"postgres://u:p@rds.amazonaws.com:5432/db",
	])("treats %s as non-local", url => {
		expect(isLocalDatabaseUrl(url)).toBe(false)
	})

	it("fails closed on an unparseable connection string", () => {
		expect(isLocalDatabaseUrl("not a url")).toBe(false)
		expect(isLocalDatabaseUrl("")).toBe(false)
	})
})

describe("resolveSeedPassword", () => {
	it("uses the first supplied password and flags it as not the default", () => {
		expect(resolveSeedPassword("operator-chosen-password")).toEqual({
			password: "operator-chosen-password",
			usedDefault: false,
		})
	})

	it("keeps the admin precedence: SEED_ADMIN_PASSWORD, then SEED_DEFAULT_PASSWORD", () => {
		expect(resolveSeedPassword("admin-pw", "default-pw").password).toBe("admin-pw")
		expect(resolveSeedPassword(undefined, "default-pw").password).toBe("default-pw")
		expect(resolveSeedPassword("   ", "default-pw").password).toBe("default-pw")
	})

	it("falls back to the documented default password123 when nothing is set", () => {
		expect(resolveSeedPassword(undefined)).toEqual({ password: "password123", usedDefault: true })
		expect(resolveSeedPassword("  ", undefined)).toEqual({
			password: DEFAULT_SEED_PASSWORD,
			usedDefault: true,
		})
		expect(resolveSeedPassword()).toEqual({ password: DEFAULT_SEED_PASSWORD, usedDefault: true })
	})
})

describe("seedPasswordNotices", () => {
	it("says nothing when a password variable was set", () => {
		expect(
			seedPasswordNotices({ usedDefault: false, nodeEnv: "production", demoMode: true })
		).toEqual({ info: [], warnings: [] })
	})

	it("names the default password when it is used", () => {
		expect(
			seedPasswordNotices({ usedDefault: true, nodeEnv: "development", demoMode: false })
		).toEqual({
			info: [DEFAULT_SEED_PASSWORD_NOTICE],
			warnings: [],
		})
		expect(DEFAULT_SEED_PASSWORD_NOTICE).toBe(
			'Seed accounts use the default password "password123" (set SEED_DEFAULT_PASSWORD to change it).'
		)
	})

	it("warns loudly in a production-mode demo using the default", () => {
		expect(
			seedPasswordNotices({ usedDefault: true, nodeEnv: "production", demoMode: true })
		).toEqual({
			info: [DEFAULT_SEED_PASSWORD_NOTICE],
			warnings: [DEMO_PUBLIC_PASSWORD_WARNING],
		})
	})
})

describe("hasForcePasswordFlag", () => {
	it("detects the flag and defaults to not forcing", () => {
		expect(hasForcePasswordFlag([FORCE_PASSWORD_FLAG])).toBe(true)
		expect(hasForcePasswordFlag(["--other", FORCE_PASSWORD_FLAG])).toBe(true)
		expect(hasForcePasswordFlag([])).toBe(false)
		expect(hasForcePasswordFlag(["--force"])).toBe(false)
	})
})

describe("shouldWritePassword", () => {
	it("writes a password for an account that does not exist yet", () => {
		expect(shouldWritePassword({ accountExists: false, forcePassword: false })).toBe(true)
	})

	it("preserves an existing password on a plain re-run", () => {
		expect(shouldWritePassword({ accountExists: true, forcePassword: false })).toBe(false)
	})

	it("rotates an existing password only with the explicit flag", () => {
		expect(shouldWritePassword({ accountExists: true, forcePassword: true })).toBe(true)
	})
})
