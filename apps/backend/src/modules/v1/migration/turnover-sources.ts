import { lstat, readdir } from "node:fs/promises"
import { join, relative, sep } from "node:path"

import { sourceDirArchivePath } from "./turnover-rules"

/** One file of the release folder and where it goes in the archive. */
export interface ReleaseFile {
	absolutePath: string
	archivePath: string
	component: "source" | "docs" | "config"
}

export interface ReleaseFolder {
	/** null when the folder is set and readable; otherwise why it cannot be used. */
	problem: string | null
	files: ReleaseFile[]
	/** Files left out on purpose (secret-looking env files, links, odd names). */
	skipped: string[]
}

function isNotFound(error: unknown): boolean {
	return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

/**
 * RON-245: the release folder named by TURNOVER_SOURCE_DIR, made by
 * scripts/turnover/build-source-bundle.sh. Only regular files are taken;
 * links are skipped so the folder cannot point the export at other files,
 * and any real .env file is skipped so no secret leaves with the archive.
 */
export async function readReleaseFolder(dir: string | undefined): Promise<ReleaseFolder> {
	if (!dir)
		return { problem: "TURNOVER_SOURCE_DIR is not set on the server.", files: [], skipped: [] }
	try {
		const info = await lstat(dir)
		if (!info.isDirectory()) {
			return { problem: "TURNOVER_SOURCE_DIR is not a folder.", files: [], skipped: [] }
		}
	} catch (error) {
		if (isNotFound(error)) {
			return {
				problem: "TURNOVER_SOURCE_DIR points to a folder that does not exist on the server.",
				files: [],
				skipped: [],
			}
		}
		throw error
	}

	const files: ReleaseFile[] = []
	const skipped: string[] = []
	const names = (await readdir(dir, { recursive: true })).sort()
	for (const name of names) {
		const absolutePath = join(dir, name)
		const info = await lstat(absolutePath)
		if (info.isDirectory()) continue
		const rel = relative(dir, absolutePath).split(sep).join("/")
		if (!info.isFile()) {
			skipped.push(rel)
			continue
		}
		const target = sourceDirArchivePath(rel)
		if (!target) {
			skipped.push(rel)
			continue
		}
		files.push({ absolutePath, archivePath: target.path, component: target.component })
	}
	return { problem: null, files, skipped }
}
