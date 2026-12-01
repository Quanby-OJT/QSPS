/* eslint-disable no-console -- CLI entrypoint: stdout is this script's only UI. */
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import pg from "pg"

import { buildStaging, type LegacyRows } from "./build-staging"
import { parseCodeMap } from "./code-map"
import { chunk, sha256Hex, toCsv } from "./csv"
import { checkLegacyUrl } from "./guard"
import { LEGACY_QUERIES } from "./legacy-schema"
import { LOAD_ORDER, STAGING_COLUMNS } from "./transform"

/**
 * MIG-5 step 1: read a RESTORED COPY of the legacy database and write the
 * staging files for users, code mappings, bookings, payments and documents.
 *
 *   LEGACY_DATABASE_URL=postgres://postgres@localhost:5432/legacy_restore pnpm extract
 *
 * Options: --code-map <file> (default config/code-map.json), --out <dir>
 * (default out/<timestamp>). Writes staging/*.csv, unmapped.csv and
 * manifest.json (counts and sha256 per file, run time). Reads inside a
 * read-only transaction and never selects a password column. Prints counts
 * only, never a record.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")

function option(name: string): string | undefined {
	const index = process.argv.indexOf(`--${name}`)
	return index === -1 ? undefined : process.argv[index + 1]
}

async function readLegacy(url: string): Promise<LegacyRows> {
	const client = new pg.Client({ connectionString: url })
	await client.connect()
	try {
		await client.query("begin transaction read only")
		const [clients, bookingItems, payments, certificates] = [
			(await client.query(LEGACY_QUERIES.clients)).rows,
			(await client.query(LEGACY_QUERIES.bookingItems)).rows,
			(await client.query(LEGACY_QUERIES.payments)).rows,
			(await client.query(LEGACY_QUERIES.certificates)).rows,
		]
		await client.query("rollback")
		return { clients, bookingItems, payments, certificates } as LegacyRows
	} finally {
		await client.end()
	}
}

async function main(): Promise<void> {
	const url = process.env.LEGACY_DATABASE_URL ?? ""
	const allowed = (process.env.LEGACY_ALLOWED_HOSTS ?? "")
		.split(",")
		.map(h => h.trim())
		.filter(Boolean)
	const check = checkLegacyUrl(url, allowed)
	if (!check.ok) throw new Error(check.problem)

	const codeMapPath = resolve(option("code-map") ?? join(ROOT, "config", "code-map.json"))
	const codeMap = parseCodeMap(JSON.parse(await readFile(codeMapPath, "utf8")))
	const outDir = resolve(
		option("out") ?? join(ROOT, "out", new Date().toISOString().replace(/[:.]/g, "-"))
	)

	const started = Date.now()
	const staging = buildStaging(await readLegacy(url), codeMap)
	await mkdir(join(outDir, "staging"), { recursive: true })

	const files: { entity: string; file: string; records: number; sha256: string }[] = []
	let step = 0
	for (const entity of LOAD_ORDER) {
		step += 1
		const parts = chunk(staging.records[entity])
		for (const [index, part] of parts.entries()) {
			const suffix = parts.length > 1 ? `.part${index + 1}` : ""
			// Forward slashes on every OS, so a manifest reads the same anywhere.
			const file = `staging/${step}-${entity}${suffix}.csv`
			const body = toCsv(STAGING_COLUMNS[entity], part)
			await writeFile(join(outDir, file), body, "utf8")
			files.push({ entity, file, records: part.length, sha256: sha256Hex(body) })
		}
	}
	await writeFile(
		join(outDir, "unmapped.csv"),
		toCsv(["entity", "legacy_id", "reason"], staging.unmapped),
		"utf8"
	)

	const manifest = {
		ticket: "MIG-5",
		source: { host: check.host, database: check.database },
		codeMap: relative(ROOT, codeMapPath),
		startedAt: new Date(started).toISOString(),
		durationMs: Date.now() - started,
		files,
		unmapped: staging.unmapped.length,
		missingCodes: staging.missingCodes,
	}
	await writeFile(
		join(outDir, "manifest.json"),
		`${JSON.stringify(manifest, null, "\t")}\n`,
		"utf8"
	)

	console.log(`Extracted from ${check.database} on ${check.host} in ${manifest.durationMs} ms.`)
	for (const file of files) console.log(`  ${file.file}: ${file.records} records`)
	console.log(`  unmapped.csv: ${staging.unmapped.length} records left out (see the reasons there)`)
	for (const missing of staging.missingCodes) {
		console.log(
			`  Not in the code map: ${missing.kind} ${missing.code} (records using it will be invalid)`
		)
	}
	console.log(
		`Output: ${outDir}\nThis is personal data: keep it on this machine and run \`pnpm purge\` after sign-off.`
	)
}

main().catch((error: unknown) => {
	console.error(`Extraction failed: ${error instanceof Error ? error.message : String(error)}`)
	process.exitCode = 1
})
