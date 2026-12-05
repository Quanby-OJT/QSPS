import { execSync } from "node:child_process"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { DEMO_COUNTED_TABLES } from "./counts.js"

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

function runSeedDemo(): Record<string, number> {
	const output = execSync("pnpm run seed:demo", {
		cwd: packageRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		env: { ...process.env, NODE_ENV: "test" },
	})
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
	it("gives the same row counts when run twice (no duplicates)", () => {
		const first = runSeedDemo()
		const second = runSeedDemo()

		expect(Object.keys(first).sort()).toEqual([...DEMO_COUNTED_TABLES].sort())
		expect(second).toEqual(first)
		expect(first.users).toBeGreaterThan(0)
	}, 600_000)
})
