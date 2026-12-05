import { describe, expect, it } from "vitest"

import {
	DEFAULT_SEED_PASSWORD,
	DEFAULT_SEED_PASSWORD_NOTICE,
	DEMO_PRODUCTION_WARNING,
	DEMO_PUBLIC_PASSWORD_WARNING,
	SeedRefusedError,
} from "../seed-guard.js"
import { prepareDemoSeed } from "./demo-env.js"

// RON-280 AC3: the demo seed refuses production before touching the database.
// prepareDemoSeed runs before any Pool is created (demo-seed.ts, reset-demo.ts,
// guard-check.ts), so throwing here means no connection was ever opened.

const LOCAL_URL = "postgres://postgres@127.0.0.1:5432/qsps_demo_test"
const base = { DATABASE_URL: LOCAL_URL, SEED_DEFAULT_PASSWORD: "unit-test-only-password" }

describe("prepareDemoSeed", () => {
	it("refuses NODE_ENV=production when DEMO_MODE is unset", () => {
		expect(() => prepareDemoSeed({ ...base, NODE_ENV: "production" }, [])).toThrow(SeedRefusedError)
	})

	it("refuses NODE_ENV=production when DEMO_MODE is false", () => {
		expect(() =>
			prepareDemoSeed({ ...base, NODE_ENV: "production", DEMO_MODE: "false" }, [])
		).toThrow(SeedRefusedError)
	})

	it("refuses production before it even looks at the password", () => {
		expect(() => prepareDemoSeed({ DATABASE_URL: LOCAL_URL, NODE_ENV: "production" }, [])).toThrow(
			SeedRefusedError
		)
	})

	it("warns and continues in production when DEMO_MODE=true", () => {
		const plan = prepareDemoSeed({ ...base, NODE_ENV: "production", DEMO_MODE: "TRUE" }, [])
		expect(plan.warnings).toEqual([DEMO_PRODUCTION_WARNING])
		expect(plan.notices).toEqual([])
		expect(plan.demoMode).toBe(true)
		expect(plan.fakeGateway).toBe(true)
	})

	it("uses SEED_DEFAULT_PASSWORD when set, and never names it", () => {
		const plan = prepareDemoSeed(base, [])
		expect(plan.password).toBe("unit-test-only-password")
		expect(plan.passwordIsDefault).toBe(false)
		expect(plan.notices).toEqual([])
		expect(plan.warnings).toEqual([])
	})

	it("falls back to password123 when SEED_DEFAULT_PASSWORD is unset or blank, and says so", () => {
		for (const env of [
			{ DATABASE_URL: LOCAL_URL },
			{ DATABASE_URL: LOCAL_URL, SEED_DEFAULT_PASSWORD: "  " },
		]) {
			const plan = prepareDemoSeed(env, [])
			expect(plan.password).toBe(DEFAULT_SEED_PASSWORD)
			expect(plan.password).toBe("password123")
			expect(plan.passwordIsDefault).toBe(true)
			expect(plan.notices).toEqual([DEFAULT_SEED_PASSWORD_NOTICE])
			expect(plan.warnings).toEqual([])
		}
	})

	it("does not use SEED_ADMIN_PASSWORD for the demo accounts (that one is the admin's only)", () => {
		const plan = prepareDemoSeed({ DATABASE_URL: LOCAL_URL, SEED_ADMIN_PASSWORD: "admin-only" }, [])
		expect(plan.password).toBe(DEFAULT_SEED_PASSWORD)
	})

	it("warns loudly when a production-mode demo uses the public default password", () => {
		const plan = prepareDemoSeed(
			{ DATABASE_URL: LOCAL_URL, NODE_ENV: "production", DEMO_MODE: "true" },
			[]
		)
		expect(plan.password).toBe(DEFAULT_SEED_PASSWORD)
		expect(plan.warnings).toEqual([DEMO_PRODUCTION_WARNING, DEMO_PUBLIC_PASSWORD_WARNING])
		expect(plan.notices).toEqual([DEFAULT_SEED_PASSWORD_NOTICE])
	})

	it("refuses a non-local database without the remote opt-in", () => {
		expect(() =>
			prepareDemoSeed({ ...base, DATABASE_URL: "postgres://u@db.prod.example.com/app" }, [])
		).toThrow(SeedRefusedError)
	})

	it("turns the fake gateway on for DEMO_MODE or the legacy PAYMENT_FAKE_ENABLED switch", () => {
		expect(prepareDemoSeed(base, []).fakeGateway).toBe(false)
		expect(prepareDemoSeed({ ...base, PAYMENT_FAKE_ENABLED: "true" }, []).fakeGateway).toBe(true)
		const demo = prepareDemoSeed({ ...base, DEMO_MODE: "1" }, [])
		expect(demo.demoMode).toBe(true)
		expect(demo.warnings).toEqual([])
	})

	it("reads --force-password", () => {
		expect(prepareDemoSeed(base, ["--force-password"]).forcePassword).toBe(true)
		expect(prepareDemoSeed(base, []).forcePassword).toBe(false)
	})
})
