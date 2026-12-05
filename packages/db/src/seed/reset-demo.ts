/* eslint-disable no-console -- CLI entrypoint: stdout/stderr is this script's only UI. */
import "dotenv/config"

import { Pool } from "pg"

import { describeDatabase, exitWithSeedError } from "./cli.js"
import { prepareDemoSeed } from "./demo-env.js"

/**
 * RON-280: first half of `pnpm db:reset:demo`. Empties the database named in
 * DATABASE_URL (and only that one) by dropping its application schemas;
 * the script then runs `seed:demo`, which migrates from scratch and seeds.
 *
 * Same guard as the seed: refused in production without DEMO_MODE, and on a
 * non-local database without ALLOW_REMOTE_SEED=true, before connecting.
 * Dropping the schemas (not deleting rows) is required: the audit log refuses
 * DELETE and TRUNCATE by design. Cluster-wide roles are left alone.
 */

/** `public` holds the application tables; `drizzle` holds the migration journal. */
const APPLICATION_SCHEMAS = ["public", "drizzle"] as const

async function resetDemo(): Promise<void> {
	const plan = prepareDemoSeed(process.env, process.argv.slice(2))
	for (const warning of plan.warnings) console.warn(warning)

	const pool = new Pool({ connectionString: plan.databaseUrl })
	try {
		const client = await pool.connect()
		try {
			await client.query("begin")
			for (const schemaName of APPLICATION_SCHEMAS) {
				await client.query(`drop schema if exists "${schemaName}" cascade`)
			}
			await client.query('create schema "public"')
			await client.query("commit")
		} catch (error) {
			await client.query("rollback")
			throw error
		} finally {
			client.release()
		}
		console.log(
			`Emptied ${describeDatabase(plan.databaseUrl)} (schemas: ${APPLICATION_SCHEMAS.join(", ")}). Re-creating it with seed:demo…`
		)
	} finally {
		await pool.end()
	}
}

void resetDemo().catch(error => exitWithSeedError(error, "Demo reset"))
