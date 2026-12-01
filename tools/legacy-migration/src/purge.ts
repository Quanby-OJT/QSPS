/* eslint-disable no-console -- CLI entrypoint: stdout is this script's only UI. */
import { rm } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * MIG-5: deletes everything the scripts derived from the legacy dump (out/)
 * and any dump kept under dumps/, once BOQ has signed off. The restored
 * database itself is dropped by hand (runbook, "After sign-off").
 * Needs --yes, because it cannot be undone.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")

async function main(): Promise<void> {
	if (!process.argv.includes("--yes")) {
		console.log(
			"This permanently deletes tools/legacy-migration/out and dumps. Run again with --yes to confirm."
		)
		return
	}
	for (const folder of ["out", "dumps"]) {
		await rm(join(ROOT, folder), { recursive: true, force: true })
		console.log(`Deleted ${folder}/`)
	}
	console.log(
		"Now drop the restored legacy database (see docs/migration/CUTOVER-RUNBOOK.md, After sign-off)."
	)
}

main().catch((error: unknown) => {
	console.error(`Purge failed: ${error instanceof Error ? error.message : String(error)}`)
	process.exitCode = 1
})
