/**
 * MIG-6 / RON-245: opens a turnover archive with BOQ's key and checks it.
 *
 *   $env:TURNOVER_EXPORT_KEY="<key>"
 *   pnpm --filter @repo/backend turnover:decrypt <full path to .qsps-turnover> <full path to out.zip> [--no-verify]
 *
 * Reads both formats (QSPSTRN1 and the streamed QSPSTRN2). After decrypting it
 * checks every file in the ZIP against manifest.json (size and sha256) and
 * prints the status of each part: database, OpenAPI, config, stored files,
 * source and docs. Exits 1 on a wrong key, a changed file or a failed check.
 */
import { parseTurnoverKey } from "../modules/v1/migration/turnover-rules"
import { decryptTurnoverFile, verifyTurnoverZip } from "../modules/v1/migration/turnover-verify"

const USAGE =
	"Usage: pnpm --filter @repo/backend turnover:decrypt <file.qsps-turnover> <out.zip> [--no-verify]"

async function main(): Promise<number> {
	const args = process.argv.slice(2)
	const verify = !args.includes("--no-verify")
	const [input, output] = args.filter(arg => arg !== "--no-verify")
	if (!input || !output) {
		console.error(USAGE)
		return 1
	}

	const key = parseTurnoverKey(process.env.TURNOVER_EXPORT_KEY)
	const format = await decryptTurnoverFile(input, output, key)
	console.log(`Decrypted ${input} (format ${format}) to ${output}`)
	if (!verify) return 0

	const check = await verifyTurnoverZip(output)
	console.log(
		`Checked ${check.checkedFiles} files against manifest.json (format ${check.manifest.formatVersion}, created ${check.manifest.createdAt})`
	)
	for (const part of check.manifest.components ?? []) {
		const note = part.note ? ` - ${part.note}` : ""
		console.log(
			`  ${part.name.padEnd(12)} ${part.status.padEnd(9)} ${part.fileCount} files, ${part.sizeBytes} bytes${note}`
		)
	}
	if (check.problems.length > 0) {
		for (const problem of check.problems) console.error(`  PROBLEM ${problem}`)
		console.error(`${check.problems.length} problem(s): do not accept this archive.`)
		return 1
	}
	const incomplete = (check.manifest.components ?? []).filter(part => part.status !== "included")
	if (incomplete.length > 0) {
		console.log(
			`All files match. Not complete: ${incomplete.map(part => `${part.name} (${part.status})`).join(", ")}; see the notes above.`
		)
	} else {
		console.log("All files match and every part is included.")
	}
	return 0
}

main().then(
	code => process.exit(code),
	(error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error))
		process.exit(1)
	}
)
