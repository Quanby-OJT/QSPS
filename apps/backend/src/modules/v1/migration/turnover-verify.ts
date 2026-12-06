import { createReadStream, createWriteStream } from "node:fs"
import { open, readFile, rename, rm, writeFile } from "node:fs/promises"
import { pipeline } from "node:stream/promises"

import type { TurnoverManifest } from "@repo/contracts"

import { TurnoverDecryptStream, turnoverFormatOf } from "./turnover-crypto"
import { decryptArchive } from "./turnover-rules"
import { hashZipEntry, readZipDirectory } from "./turnover-zip"

/**
 * RON-245: opens a turnover file (format 1 or 2) into a plain ZIP. Writes to
 * `<output>.partial` and renames only when the whole file decrypted and every
 * chunk authenticated, so a wrong key or a changed file never leaves a ZIP.
 */
export async function decryptTurnoverFile(
	input: string,
	output: string,
	key: Buffer
): Promise<1 | 2> {
	const head = Buffer.alloc(8)
	const handle = await open(input, "r")
	try {
		await handle.read(head, 0, 8, 0)
	} finally {
		await handle.close()
	}
	const format = turnoverFormatOf(head)
	if (!format) throw new Error("This is not a QSPS turnover file")

	const partial = `${output}.partial`
	try {
		if (format === 1) {
			await writeFile(partial, decryptArchive(await readFile(input), key))
		} else {
			await pipeline(
				createReadStream(input),
				new TurnoverDecryptStream(key),
				createWriteStream(partial)
			)
		}
		await rename(partial, output)
	} catch (error) {
		await rm(partial, { force: true })
		throw error
	}
	return format
}

export interface TurnoverCheck {
	manifest: TurnoverManifest
	/** Files whose size or sha256 differ from manifest.json, or that are missing. */
	problems: string[]
	checkedFiles: number
}

/**
 * Checks a decrypted ZIP against its manifest.json: every listed file is
 * present with the same size and sha256, every entry's CRC is right, and
 * nothing is in the ZIP that the manifest does not list.
 */
export async function verifyTurnoverZip(zipPath: string): Promise<TurnoverCheck> {
	const entries = await readZipDirectory(zipPath)
	const byPath = new Map(entries.map(entry => [entry.path, entry]))
	const manifestEntry = byPath.get("manifest.json")
	if (!manifestEntry) throw new Error("The archive has no manifest.json")
	const { data } = await hashZipEntry(zipPath, manifestEntry, true)
	const manifest = JSON.parse((data ?? Buffer.alloc(0)).toString("utf8")) as TurnoverManifest

	const problems: string[] = []
	const listed = new Set<string>()
	for (const file of manifest.files) {
		listed.add(file.path)
		const entry = byPath.get(file.path)
		if (!entry) {
			problems.push(`${file.path}: listed in manifest.json but not in the archive`)
			continue
		}
		try {
			const actual = await hashZipEntry(zipPath, entry)
			if (actual.sizeBytes !== file.sizeBytes || actual.sha256 !== file.sha256) {
				problems.push(`${file.path}: size or sha256 does not match manifest.json`)
			}
		} catch (error) {
			problems.push(error instanceof Error ? error.message : String(error))
		}
	}
	for (const entry of entries) {
		if (entry.path !== "manifest.json" && !listed.has(entry.path)) {
			problems.push(`${entry.path}: in the archive but not listed in manifest.json`)
		}
	}
	return { manifest, problems, checkedFiles: manifest.files.length }
}
