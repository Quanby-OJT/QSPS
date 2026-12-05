import { execSync } from "node:child_process"
import path from "node:path"
import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"

import { isDemoModeValue } from "@repo/contracts/demo-mode"

import { DEMO_COUNTED_TABLES } from "./counts.js"
import { SETTLEMENT_SUMMARY_KEY } from "./settlement.js"

/**
 * RON-280 AC1 + AC5: runs the real `seed:demo` twice against a throwaway
 * database and checks the second run changes no row count.
 *
 * Opt-in: needs SEED_DB_TEST=1, DATABASE_URL pointing at a disposable local
 * database, and SEED_DEFAULT_PASSWORD. CI runs it in the backend-e2e job
 * (`pnpm -F @repo/db test:seed-db`); a plain `pnpm test` skips it.
 */

const enabled = process.env.SEED_DB_TEST === "1"
const packageRoot = path.resolve(import.meta.dirname, "..", "..")

let lastOutput = ""

function runSeedDemo(): Record<string, number> {
	const output = execSync("pnpm run seed:demo", {
		cwd: packageRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		env: { ...process.env, NODE_ENV: "test" },
	})
	lastOutput = output
	const counts: Record<string, number> = {}
	const lines = output.split(/\r?\n/)
	const start = lines.findIndex(line => line.trim() === "Row counts:")
	for (const line of lines.slice(start + 1)) {
		const match = /^\s+([a-z_]+)\s+(\d+)$/.exec(line)
		if (match?.[1] && match[2]) counts[match[1]] = Number(match[2])
	}
	return counts
}

describe.skipIf(!enabled)("db:seed:demo against a throwaway database", () => {
	const pool = new Pool({ connectionString: process.env.DATABASE_URL })
	afterAll(async () => {
		await pool.end()
	})

	it("gives the same row counts when run twice (no duplicates)", () => {
		const first = runSeedDemo()
		const second = runSeedDemo()

		expect(Object.keys(first).sort()).toEqual([...DEMO_COUNTED_TABLES].sort())
		expect(second).toEqual(first)
		expect(first.users).toBeGreaterThan(0)
	}, 600_000)

	// Integration item 4: with DEMO_MODE on there is a recent day to generate a settlement file for.
	it.skipIf(!isDemoModeValue(process.env.DEMO_MODE))(
		"names a recent day of demo payments ready to import (DEMO_MODE on)",
		() => {
			if (!lastOutput) runSeedDemo()
			const line = lastOutput.split(/\r?\n/).find(row => row.includes(SETTLEMENT_SUMMARY_KEY))
			expect(line).toMatch(/\d{4}-\d{2}-\d{2}: demo-/)
		},
		600_000
	)

	// Integration item 2: every seeded gateway payment is flagged simulated, cashier ones are not.
	it("flags every fake/demo-* payment as simulated and no onsite one", async () => {
		if (!lastOutput) runSeedDemo()
		const unflagged = await pool.query<{ count: string }>(
			`select count(*)::text as count from payments
			 where (provider_code = 'fake' or provider_code like 'demo-%') and not is_simulated`
		)
		expect(Number(unflagged.rows[0]?.count)).toBe(0)
		const onsiteFlagged = await pool.query<{ count: string }>(
			`select count(*)::text as count from payments where provider_code = 'onsite' and is_simulated`
		)
		expect(Number(onsiteFlagged.rows[0]?.count)).toBe(0)
	}, 600_000)
})
