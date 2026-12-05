import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

import {
	prepareDevFixtures,
	RPT4_SCOPE_TEST_EMAIL,
	RPT4_SCOPE_TEST_ROLE,
} from "./seed-dev-fixtures.js"
import { SeedRefusedError } from "./seed-guard.js"

// RON-257 (R036, R048): the RPT-4 test account is opt-in and local only.

const LOCAL_URL = "postgres://postgres:password@localhost:5432/qsps"
const REMOTE_URL = "postgres://app:hunter2@db.example.com:5432/app"

function env(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
	return {
		NODE_ENV: "development",
		DATABASE_URL: LOCAL_URL,
		SEED_ADMIN_PASSWORD: "fixture-plan-password",
		...overrides,
	}
}

describe("prepareDevFixtures", () => {
	it.each(["production", "staging", "Staging"])(
		"refuses NODE_ENV=%s before connecting",
		nodeEnv => {
			expect(() => prepareDevFixtures(env({ NODE_ENV: nodeEnv }), [])).toThrow(SeedRefusedError)
		}
	)

	it("refuses a non-local database like db:seed does", () => {
		expect(() => prepareDevFixtures(env({ DATABASE_URL: REMOTE_URL }), [])).toThrow(
			SeedRefusedError
		)
	})

	it("plans a local development run with the env password and the --force-password flag", () => {
		expect(prepareDevFixtures(env(), ["--force-password"])).toEqual({
			databaseUrl: LOCAL_URL,
			password: "fixture-plan-password",
			passwordGenerated: false,
			forcePassword: true,
		})
	})
})

describe("default seed and cleanup migration", () => {
	const srcDir = fileURLToPath(new URL("./", import.meta.url))

	it("db:seed (seed.ts) no longer creates the RPT-4 role or user", () => {
		const seed = readFileSync(`${srcDir}seed.ts`, "utf8")
		expect(seed).not.toContain(RPT4_SCOPE_TEST_ROLE)
		expect(seed).not.toContain(RPT4_SCOPE_TEST_EMAIL)
		expect(seed).not.toMatch(/rpt4/i)
	})

	it("a migration removes the fixture from databases that already have it", () => {
		const folder = readdirSync(`${srcDir}migrations`).find(name =>
			name.endsWith("_cleanup_rpt4_dev_fixtures")
		)
		expect(folder).toBeDefined()
		const sql = readFileSync(`${srcDir}migrations/${folder}/migration.sql`, "utf8")
		expect(sql).toContain(`'${RPT4_SCOPE_TEST_ROLE}'`)
		expect(sql).toContain(`'${RPT4_SCOPE_TEST_EMAIL}'`)
		expect(sql).toContain("seed-user-rpt4-scope-staff")
	})
})
