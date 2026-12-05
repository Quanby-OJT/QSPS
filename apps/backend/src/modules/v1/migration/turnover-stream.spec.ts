import { execFileSync, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { createWriteStream, existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { PassThrough, Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { inflateRawSync } from "node:zlib"

import { TurnoverDecryptStream, TurnoverEncryptStream } from "./turnover-crypto"
import { encryptArchive, sha256Hex } from "./turnover-rules"
import { readReleaseFolder } from "./turnover-sources"
import { decryptTurnoverFile, verifyTurnoverZip } from "./turnover-verify"
import { crc32Update, readZipDirectory, ZipStreamWriter, type ZipEntryResult } from "./turnover-zip"

const key = randomBytes(32)
let dir: string

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "qsps-turnover-spec-"))
})

afterAll(async () => {
	await rm(dir, { recursive: true, force: true })
})

async function encrypt(plain: Buffer, chunkBytes = 64): Promise<Buffer> {
	const parts: Buffer[] = []
	const out = new PassThrough()
	out.on("data", (chunk: Buffer) => parts.push(chunk))
	await pipeline(Readable.from([plain]), new TurnoverEncryptStream(key, chunkBytes), out)
	return Buffer.concat(parts)
}

async function decrypt(file: Buffer, withKey = key): Promise<Buffer> {
	const parts: Buffer[] = []
	const out = new PassThrough()
	out.on("data", (chunk: Buffer) => parts.push(chunk))
	// Fed in odd-sized pieces, as a file stream would.
	const pieces: Buffer[] = []
	for (let at = 0; at < file.length; at += 37) pieces.push(file.subarray(at, at + 37))
	await pipeline(Readable.from(pieces), new TurnoverDecryptStream(withKey), out)
	return Buffer.concat(parts)
}

/** A turnover-like archive with a manifest, written the way the service writes it. */
async function writeTurnover(
	path: string,
	entries: [string, Buffer | string | Readable][]
): Promise<ZipEntryResult[]> {
	const out = new PassThrough()
	const done = pipeline(out, new TurnoverEncryptStream(key, 4096), createWriteStream(path))
	const zip = new ZipStreamWriter(out)
	const files: ZipEntryResult[] = []
	for (const [name, data] of entries) files.push(await zip.add(name, data))
	await zip.add(
		"manifest.json",
		JSON.stringify({ formatVersion: 2, createdAt: "2026-12-06T00:00:00Z", files, tables: [] })
	)
	await zip.finish()
	await done
	return files
}

describe("turnover streaming format (RON-245)", () => {
	it("round-trips across chunk boundaries, including empty input", async () => {
		for (const size of [0, 1, 63, 64, 65, 128, 1000]) {
			const plain = randomBytes(size)
			const file = await encrypt(plain)
			expect(file.subarray(0, 8).toString("ascii")).toBe("QSPSTRN2")
			expect(await decrypt(file)).toEqual(plain)
		}
	})

	it("refuses a wrong key, a changed byte, a cut-off file and trailing data", async () => {
		const file = await encrypt(randomBytes(300))
		await expect(decrypt(file, randomBytes(32))).rejects.toThrow(/Wrong key/)

		const changed = Buffer.from(file)
		changed[changed.length - 20]! ^= 1
		await expect(decrypt(changed)).rejects.toThrow(/damaged or was changed/)

		// Cut exactly at a record boundary: every record left is valid, but the final one is gone.
		const recordBytes = 5 + 64 + 16
		const cut = file.subarray(0, 20 + 2 * recordBytes)
		await expect(decrypt(cut)).rejects.toThrow(/incomplete/)

		await expect(decrypt(Buffer.concat([file, Buffer.from([0])]))).rejects.toThrow(
			/after its last chunk/
		)
	})

	it("refuses records in another order", async () => {
		const file = await encrypt(randomBytes(64 * 3 + 10))
		const recordBytes = 5 + 64 + 16
		const header = file.subarray(0, 20)
		const first = file.subarray(20, 20 + recordBytes)
		const second = file.subarray(20 + recordBytes, 20 + 2 * recordBytes)
		const rest = file.subarray(20 + 2 * recordBytes)
		await expect(decrypt(Buffer.concat([header, second, first, rest]))).rejects.toThrow(
			/damaged or was changed/
		)
	})

	it("writes a ZIP64 archive that it reads back entry by entry", async () => {
		const path = join(dir, "plain.zip")
		const out = createWriteStream(path)
		const zip = new ZipStreamWriter(out)
		const text = "COPY users;\n".repeat(500)
		const bundle = randomBytes(5000)
		await zip.add("database/02-data.sql", text)
		await zip.add(
			"source/qsps.bundle",
			Readable.from([bundle.subarray(0, 10), bundle.subarray(10)])
		)
		await zip.add("empty.txt", "")
		await zip.finish()

		const entries = await readZipDirectory(path)
		expect(entries.map(entry => [entry.path, entry.size, entry.method])).toEqual([
			["database/02-data.sql", text.length, 8],
			["source/qsps.bundle", 5000, 0],
			["empty.txt", 0, 8],
		])
		const raw = await readFile(path)
		const sql = entries[0]!
		const start = sql.localOffset + 30 + raw.readUInt16LE(sql.localOffset + 26) + 20
		expect(inflateRawSync(raw.subarray(start, start + sql.compressedSize)).toString()).toBe(text)
		expect(crc32Update(0, Buffer.from(text))).toBe(sql.crc)
		await expect(zip.add("late.txt", "x")).rejects.toThrow(/already finished/)
	})

	it("refuses unsafe or duplicate entry names", async () => {
		const zip = new ZipStreamWriter(new PassThrough().resume())
		await expect(zip.add("../etc/passwd", "x")).rejects.toThrow(/Invalid archive path/)
		await expect(zip.add("/abs", "x")).rejects.toThrow(/Invalid archive path/)
		await expect(zip.add("a\\b", "x")).rejects.toThrow(/Invalid archive path/)
		await zip.add("a.txt", "x")
		await expect(zip.add("a.txt", "y")).rejects.toThrow(/Duplicate/)
	})

	it("decrypts a turnover file and checks every file against manifest.json", async () => {
		const encrypted = join(dir, "ok.qsps-turnover")
		const files = await writeTurnover(encrypted, [
			["database/01-schema.sql", "CREATE TABLE x ();"],
			["files/archive/audit_log/1-2.jsonl.gz", randomBytes(9000)],
			["source/qsps.bundle", randomBytes(20000)],
		])
		const zipPath = join(dir, "ok.zip")
		expect(await decryptTurnoverFile(encrypted, zipPath, key)).toBe(2)
		const check = await verifyTurnoverZip(zipPath)
		expect(check.problems).toEqual([])
		expect(check.checkedFiles).toBe(3)
		expect(check.manifest.files.map(file => file.sha256)).toEqual(files.map(file => file.sha256))
	})

	it("reports a file that does not match the manifest", async () => {
		const encrypted = join(dir, "bad.qsps-turnover")
		const out = new PassThrough()
		const done = pipeline(out, new TurnoverEncryptStream(key), createWriteStream(encrypted))
		const zip = new ZipStreamWriter(out)
		await zip.add("a.txt", "real")
		await zip.add(
			"manifest.json",
			JSON.stringify({
				formatVersion: 2,
				createdAt: "x",
				files: [
					{ path: "a.txt", sizeBytes: 4, sha256: sha256Hex("fake") },
					{ path: "gone.txt", sizeBytes: 1, sha256: sha256Hex("g") },
				],
				tables: [],
			})
		)
		await zip.finish()
		await done
		const zipPath = join(dir, "bad.zip")
		await decryptTurnoverFile(encrypted, zipPath, key)
		const { problems } = await verifyTurnoverZip(zipPath)
		expect(problems).toEqual([
			"a.txt: size or sha256 does not match manifest.json",
			"gone.txt: listed in manifest.json but not in the archive",
		])
	})

	it("still opens a format 1 file, and leaves no ZIP behind on a wrong key", async () => {
		const legacy = join(dir, "v1.qsps-turnover")
		await writeFile(legacy, encryptArchive(Buffer.from("old zip bytes"), key))
		expect(await decryptTurnoverFile(legacy, join(dir, "v1.zip"), key)).toBe(1)
		expect((await readFile(join(dir, "v1.zip"))).toString()).toBe("old zip bytes")

		const wrong = join(dir, "wrong.zip")
		await expect(decryptTurnoverFile(legacy, wrong, randomBytes(32))).rejects.toThrow()
		await expect(readFile(wrong)).rejects.toThrow()
		await expect(readFile(`${wrong}.partial`)).rejects.toThrow()
	})

	it("turnover-decrypt.ts decrypts, verifies and refuses a wrong key", async () => {
		const encrypted = join(dir, "script.qsps-turnover")
		await writeTurnover(encrypted, [["docs/README.md", "# QSPS"]])
		const script = resolve(__dirname, "../../../scripts/turnover-decrypt.ts")
		const tsx = require.resolve("tsx/cli")
		const run = (keyBase64: string, out: string) =>
			spawnSync(process.execPath, [tsx, script, encrypted, out], {
				env: { ...process.env, TURNOVER_EXPORT_KEY: keyBase64 },
				encoding: "utf8",
			})

		const ok = run(key.toString("base64"), join(dir, "script.zip"))
		expect(ok.stderr).toBe("")
		expect(ok.status).toBe(0)
		expect(ok.stdout).toContain("Checked 1 files against manifest.json")
		expect(ok.stdout).toContain("All files match")

		const bad = run(randomBytes(32).toString("base64"), join(dir, "script-bad.zip"))
		expect(bad.status).toBe(1)
		expect(bad.stderr).toContain("Wrong key")
	}, 60_000)
})

describe("release folder (RON-245)", () => {
	it("says why when TURNOVER_SOURCE_DIR is unset or missing", async () => {
		expect((await readReleaseFolder(undefined)).problem).toMatch(/not set/)
		expect((await readReleaseFolder(join(dir, "nope"))).problem).toMatch(/does not exist/)
	})

	it("takes the bundle, docs and templates, and never a real .env file", async () => {
		const release = join(dir, "release")
		await mkdir(join(release, "docs", "turnover"), { recursive: true })
		await mkdir(join(release, "config", "apps", "backend"), { recursive: true })
		await writeFile(join(release, "qsps-v1.bundle"), "bundle")
		await writeFile(join(release, "SOURCE.json"), "{}")
		await writeFile(join(release, "docs", "turnover", "README.md"), "# Turnover")
		await writeFile(join(release, "config", "apps", "backend", ".env.example"), "PORT=3000")
		await writeFile(join(release, "config", "apps", "backend", ".env"), "SECRET=real")
		let linked = true
		try {
			await symlink(join(release, "SOURCE.json"), join(release, "link.json"))
		} catch {
			linked = false // Windows without symlink rights
		}

		const folder = await readReleaseFolder(release)
		expect(folder.problem).toBeNull()
		expect(folder.files.map(file => [file.archivePath, file.component])).toEqual([
			["source/SOURCE.json", "source"],
			["config/templates/apps/backend/.env.example", "config"],
			["docs/turnover/README.md", "docs"],
			["source/qsps-v1.bundle", "source"],
		])
		expect(folder.skipped).toContain("config/apps/backend/.env")
		if (linked) expect(folder.skipped).toContain("link.json")
	})
})

describe("build-source-bundle.sh (RON-245)", () => {
	const repoRoot = resolve(__dirname, "../../../../../..")
	const gitExecPath = spawnSync("git", ["--exec-path"], { encoding: "utf8" })
	const hasGit = gitExecPath.status === 0
	// On Windows use Git's own bash (…/Git/mingw64/libexec/git-core -> …/Git/bin/bash.exe), never WSL's.
	const bash =
		process.platform === "win32" && hasGit
			? resolve(gitExecPath.stdout.trim(), "../../../bin/bash.exe")
			: "/bin/bash"
	const hasBash = existsSync(bash)

	;(hasGit && hasBash ? it : it.skip)(
		"builds a release folder that the export can use",
		() => {
			const out = join(dir, "built-release")
			execFileSync(
				bash,
				[join(repoRoot, "scripts", "turnover", "build-source-bundle.sh"), "HEAD", out],
				{ cwd: repoRoot, stdio: "pipe" }
			)
			return readReleaseFolder(out).then(folder => {
				const paths = folder.files.map(file => file.archivePath)
				expect(folder.problem).toBeNull()
				expect(paths).toContain("source/SOURCE.json")
				expect(paths.some(path => /^source\/qsps-.*\.bundle$/.test(path))).toBe(true)
				expect(paths.some(path => /^source\/qsps-.*\.tar\.gz$/.test(path))).toBe(true)
				expect(paths).toContain("docs/turnover/README.md")
				expect(paths).toContain("config/templates/apps/backend/.env.example")
				expect(paths.some(path => /(^|\/)\.env$/.test(path))).toBe(false)
			})
		},
		180_000
	)
})
