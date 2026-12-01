/* eslint-disable no-console -- CLI entrypoint: stdout is this script's only UI. */
import { readFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import pg from "pg"

import { checkLegacyUrl } from "./guard"

/**
 * MIG-5, local development only: creates the database named in
 * LEGACY_DATABASE_URL if it is missing and loads the MADE-UP legacy schema
 * from fixtures/legacy-sample.sql, so the scripts can run before the real
 * dump exists. Same safety checks as extraction: local or listed hosts only,
 * never a QSPS database.
 *
 *   LEGACY_DATABASE_URL=postgres://postgres@localhost:5432/legacy_sample pnpm load-fixture
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")

async function main(): Promise<void> {
	const url = process.env.LEGACY_DATABASE_URL ?? ""
	const check = checkLegacyUrl(url)
	if (!check.ok) throw new Error(check.problem)

	const admin = new URL(url)
	admin.pathname = "/postgres"
	const server = new pg.Client({ connectionString: admin.toString() })
	await server.connect()
	try {
		const exists = await server.query("select 1 from pg_database where datname = $1", [
			check.database,
		])
		if (exists.rowCount === 0) {
			await server.query(`create database "${check.database.replace(/"/g, '""')}"`)
			console.log(`Created database ${check.database}`)
		}
	} finally {
		await server.end()
	}

	const client = new pg.Client({ connectionString: url })
	await client.connect()
	try {
		await client.query(await readFile(join(ROOT, "fixtures", "legacy-sample.sql"), "utf8"))
	} finally {
		await client.end()
	}
	console.log(`Loaded the made-up legacy schema into ${check.database}.`)
}

main().catch((error: unknown) => {
	console.error(
		`Loading the fixture failed: ${error instanceof Error ? error.message : String(error)}`
	)
	process.exitCode = 1
})
