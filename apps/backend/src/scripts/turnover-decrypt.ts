/**
 * MIG-6: opens a turnover archive with BOQ's key.
 *
 *   $env:TURNOVER_EXPORT_KEY="<key>"
 *   pnpm --filter @repo/backend turnover:decrypt <full path to .qsps-turnover> <full path to out.zip>
 */
import { readFileSync, writeFileSync } from "node:fs"

import { decryptArchive, parseTurnoverKey } from "../modules/v1/migration/turnover-rules"

const [input, output] = process.argv.slice(2)
if (!input || !output) {
	console.error(
		"Usage: pnpm --filter @repo/backend turnover:decrypt <file.qsps-turnover> <out.zip>"
	)
	process.exit(1)
}

try {
	const key = parseTurnoverKey(process.env.TURNOVER_EXPORT_KEY)
	writeFileSync(output, decryptArchive(readFileSync(input), key))
	console.log(`Decrypted ${input} to ${output}`)
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error))
	process.exit(1)
}
