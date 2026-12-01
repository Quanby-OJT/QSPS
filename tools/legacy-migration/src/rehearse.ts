/* eslint-disable no-console -- CLI entrypoint: stdout is this script's only UI. */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { checkQspsApiUrl } from "./guard"
import { QspsApi } from "./qsps-api"
import { passes, rehearsalMarkdown, type BatchCounts, type FileResult } from "./rehearsal-report"

/**
 * MIG-5 step 2: load an extraction's staging files into QSPS in order and
 * record what happened, for BOQ to sign off.
 *
 *   QSPS_API_URL=http://localhost:3000/api/v1 QSPS_COOKIE="<cookie>" pnpm rehearse -- --run out/<run>
 *
 * Dry-run by default: nothing reaches a live table (Sir Sean, 1 Dec: dry-run
 * only until real data exists). `--commit` also commits each batch, and is
 * refused unless `--staging-copy` confirms the target is a disposable copy.
 * Refuses any QSPS that is not local or a staging host. Writes reports/*.csv,
 * rehearsal.json and rehearsal.md (with the sign-off sheet) into the run.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const POLL_MS = 2000
const COMMIT_TIMEOUT_MS = 30 * 60 * 1000

function option(name: string): string | undefined {
	const index = process.argv.indexOf(`--${name}`)
	return index === -1 ? undefined : process.argv[index + 1]
}

async function latestRun(): Promise<string> {
	const runs = (await readdir(join(ROOT, "out"), { withFileTypes: true }))
		.filter(entry => entry.isDirectory())
		.map(entry => entry.name)
		.sort()
	const last = runs.at(-1)
	if (!last) throw new Error("No extraction in out/. Run `pnpm extract` first.")
	return join(ROOT, "out", last)
}

async function waitForCommit(api: QspsApi, id: number): Promise<BatchCounts> {
	const deadline = Date.now() + COMMIT_TIMEOUT_MS
	for (;;) {
		const batch = await api.batch(id)
		if (batch.status !== "committing") return batch
		if (Date.now() > deadline) throw new Error(`Batch #${id} is still committing after 30 minutes`)
		await new Promise(done => setTimeout(done, POLL_MS))
	}
}

async function main(): Promise<void> {
	const apiUrl = process.env.QSPS_API_URL ?? ""
	const cookie = process.env.QSPS_COOKIE ?? ""
	const apiCheck = checkQspsApiUrl(apiUrl)
	if (!apiCheck.ok) throw new Error(apiCheck.problem)
	if (cookie === "")
		throw new Error("Set QSPS_COOKIE to the session cookie of a user with migration.imports:manage")

	const commit = process.argv.includes("--commit")
	if (commit && !process.argv.includes("--staging-copy")) {
		throw new Error(
			"--commit writes to QSPS. Add --staging-copy to confirm the target is a disposable staging copy."
		)
	}
	const threshold = Number(option("threshold") ?? "0.98")
	if (!(threshold > 0 && threshold <= 1))
		throw new Error("--threshold must be between 0 and 1, e.g. 0.98")

	const runDir = resolve(option("run") ?? (await latestRun()))
	const manifest = JSON.parse(await readFile(join(runDir, "manifest.json"), "utf8")) as {
		files: { entity: string; file: string }[]
	}
	const api = new QspsApi(apiUrl, cookie)
	await mkdir(join(runDir, "reports"), { recursive: true })

	const startedAt = new Date().toISOString()
	const started = Date.now()
	const results: FileResult[] = []
	for (const { entity, file } of manifest.files) {
		const fileStarted = Date.now()
		let batch = await api.upload(entity, join(runDir, file))
		if (commit && batch.validCount > 0) {
			await api.commit(batch.id)
			batch = await waitForCommit(api, batch.id)
		}
		const reportName = `${file.replace(/^staging[\\/]/, "").replace(/\.csv$/, "")}-batch-${batch.id}.csv`
		await writeFile(join(runDir, "reports", reportName), await api.report(batch.id), "utf8")
		const result = { file, entity, batch, durationMs: Date.now() - fileStarted }
		results.push(result)
		console.log(
			`${file}: batch #${batch.id} ${batch.status}, ${batch.sourceCount} source, ${batch.validCount} valid, ${batch.invalidCount} invalid${
				commit ? `, ${batch.importedCount} imported, ${batch.skippedCount} skipped` : ""
			}${passes(batch, threshold) ? "" : "  <- below threshold"}`
		)
	}

	const totalMs = Date.now() - started
	const summary = {
		startedAt,
		totalMs,
		threshold,
		mode: commit ? ("commit" as const) : ("dry-run" as const),
		apiHost: new URL(apiUrl).host,
		results,
	}
	await writeFile(
		join(runDir, "rehearsal.json"),
		`${JSON.stringify(summary, null, "\t")}\n`,
		"utf8"
	)
	await writeFile(join(runDir, "rehearsal.md"), rehearsalMarkdown(summary), "utf8")
	console.log(
		`Rehearsal took ${(totalMs / 1000).toFixed(1)} s. Summary and sign-off sheet: ${join(runDir, "rehearsal.md")}`
	)
}

main().catch((error: unknown) => {
	console.error(`Rehearsal failed: ${error instanceof Error ? error.message : String(error)}`)
	process.exitCode = 1
})
