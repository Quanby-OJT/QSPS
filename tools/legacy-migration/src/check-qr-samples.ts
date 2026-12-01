/* eslint-disable no-console -- CLI entrypoint: stdout is this script's only UI. */
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"

import { checkQspsApiUrl } from "./guard"
import { QspsApi } from "./qsps-api"

/**
 * MIG-5 acceptance check: the legacy documents BOQ samples (ten, per the
 * ticket) each verify in the new portal. Give a text file with one scanned QR
 * content per line, exactly as a scanner reads it:
 *
 *   QSPS_API_URL=http://localhost:3000/api/v1 pnpm check-qr -- samples.txt
 *
 * Calls the public MIG-4 lookup, so no session is needed. Prints each line's
 * result with the document number and status only (the holder stays masked)
 * and exits non-zero when any sample does not verify. Until BOQ supplies real
 * codes and MIG-5 swaps in the real QR resolver, run it with made-up codes.
 */

async function main(): Promise<void> {
	const apiUrl = process.env.QSPS_API_URL ?? ""
	const check = checkQspsApiUrl(apiUrl)
	if (!check.ok) throw new Error(check.problem)
	const file = process.argv.slice(2).find(arg => !arg.startsWith("--"))
	if (!file) throw new Error("Give the file of scanned QR contents, one per line")

	const samples = (await readFile(resolve(file), "utf8"))
		.split(/\r?\n/)
		.map(line => line.trim())
		.filter(line => line !== "" && !line.startsWith("#"))
	if (samples.length === 0) throw new Error("The samples file has no QR contents")

	const api = new QspsApi(apiUrl, "")
	let failed = 0
	for (const [index, content] of samples.entries()) {
		const result = await api.verifyLegacy(content)
		if (!result) {
			failed += 1
			console.log(`${index + 1}. NOT FOUND`)
			continue
		}
		console.log(`${index + 1}. ${String(result.documentNumber)}: ${String(result.status)}`)
	}
	console.log(`${samples.length - failed} of ${samples.length} samples verify.`)
	if (failed > 0) process.exitCode = 1
}

main().catch((error: unknown) => {
	console.error(`QR sample check failed: ${error instanceof Error ? error.message : String(error)}`)
	process.exitCode = 1
})
