import { randomBytes } from "node:crypto"

import { buildZip } from "@/common/export/zip"

import { classifyRecords, parseStagingFile } from "./import-rules"
import {
	apiManifest,
	buildManifest,
	componentOf,
	copyBlock,
	copyValue,
	csvDocument,
	decryptArchive,
	encryptArchive,
	isExportedStoredKey,
	isSecretEnvFileName,
	isSourceArchive,
	locationsStagingCsv,
	parseTurnoverKey,
	redactedConfig,
	redactEnvTemplate,
	servicesStagingCsv,
	sha256Hex,
	sourceDirArchivePath,
	storedFileArchivePath,
	turnoverStorageKey,
} from "./turnover-rules"

const key = randomBytes(32)
const noLive = {
	legacyIds: new Set<string>(),
	codes: new Set<string>(),
	serviceNames: new Set<string>(),
}

describe("turnover rules (MIG-6)", () => {
	it("accepts only a 32-byte base64 key", () => {
		expect(parseTurnoverKey(key.toString("base64"))).toEqual(key)
		expect(() => parseTurnoverKey(undefined)).toThrow(/not set/)
		expect(() => parseTurnoverKey(randomBytes(16).toString("base64"))).toThrow(/32 random bytes/)
	})

	it("encrypts and decrypts, and refuses a wrong key or a changed file", () => {
		const plain = Buffer.from("turnover archive")
		const file = encryptArchive(plain, key)
		expect(file.subarray(0, 8).toString("ascii")).toBe("QSPSTRN1")
		expect(decryptArchive(file, key)).toEqual(plain)
		expect(() => decryptArchive(file, randomBytes(32))).toThrow()
		const changed = Buffer.from(file)
		changed[changed.length - 1] = changed[changed.length - 1]! ^ 1
		expect(() => decryptArchive(changed, key)).toThrow()
		expect(() => decryptArchive(Buffer.from("not ours"), key)).toThrow(/not a QSPS turnover file/)
	})

	it("escapes COPY values and ends each block for psql", () => {
		expect(copyValue(null)).toBe("\\N")
		expect(copyValue("a\tb\nc\\d\re")).toBe("a\\tb\\nc\\\\d\\re")
		expect(copyBlock("users", ["id", "name"], [["1", null]])).toBe(
			'COPY "users" ("id", "name") FROM stdin;\n1\t\\N\n\\.\n\n'
		)
		expect(copyBlock("empty", ["id"], [])).toBe('COPY "empty" ("id") FROM stdin;\n\\.\n\n')
	})

	it("quotes CSV cells only when needed", () => {
		expect(
			csvDocument(
				["a", "b"],
				[
					["x, y", 'say "hi"'],
					[null, "plain"],
				]
			)
		).toBe('a,b\r\n"x, y","say ""hi"""\r\n,plain\r\n')
	})

	it("exports locations and services that MIG-1 re-imports as all valid", () => {
		const locations = locationsStagingCsv([
			{
				id: 7,
				legacyId: null,
				code: "MNL",
				name: "Manila",
				address: "Port Area, Manila",
				region: "NCR",
				isActive: true,
			},
			{
				id: 8,
				legacyId: "OLD-9",
				code: "CEB",
				name: "Cebu",
				address: "Pier 1",
				region: "VII",
				isActive: false,
			},
		])
		const parsedLocations = parseStagingFile(locations, "csv")
		const locationRows = classifyRecords("locations", parsedLocations.records, noLive, new Map())
		expect(locationRows.map(row => row.status)).toEqual(["valid", "valid"])
		expect(locationRows.map(row => row.legacyId)).toEqual(["QSPS-L-7", "OLD-9"])

		const services = servicesStagingCsv([
			{
				id: 3,
				legacyId: null,
				categoryCode: "sanitation",
				code: "SP",
				name: "Sanitary Permit",
				feeCentavos: 50000,
				requiresApproval: true,
				isActive: true,
			},
		])
		const parsedServices = parseStagingFile(services, "csv")
		const serviceRows = classifyRecords(
			"services",
			parsedServices.records,
			noLive,
			new Map([["sanitation", 1]])
		)
		expect(serviceRows.map(row => row.status)).toEqual(["valid"])
	})

	it("redacts secrets and URLs with passwords, and lists unset settings", () => {
		const config = redactedConfig({
			PORT: "3000",
			DATABASE_URL: "postgres://user:pw@db:5432/qsps",
			BETTER_AUTH_SECRET: "abc",
			SMTP_PASS: "pw",
			SMS_API_URL: "https://user:pw@sms.example/send",
			MAIL_FROM: "BOQ <no-reply@boq.gov.ph>",
			SMTP_HOST: undefined,
			REDIS_KEY_PREFIX: "qsps",
			AUTH_STAFF_PASSWORD_MAX_AGE_DAYS: "90",
		})
		expect(config).toContain("PORT=3000")
		expect(config).toContain("DATABASE_URL=<redacted>")
		expect(config).toContain("BETTER_AUTH_SECRET=<redacted>")
		expect(config).toContain("SMTP_PASS=<redacted>")
		expect(config).toContain("SMS_API_URL=<redacted>")
		expect(config).toContain('MAIL_FROM="BOQ <no-reply@boq.gov.ph>"')
		expect(config).toContain("# SMTP_HOST is not set")
		expect(config).toContain("REDIS_KEY_PREFIX=qsps")
		expect(config).toContain("AUTH_STAFF_PASSWORD_MAX_AGE_DAYS=90")
		expect(config).not.toContain("pw")
	})

	it("lists every file with its sha256 in the manifest", () => {
		const file = (path: string, text: string) => ({
			path,
			sizeBytes: text.length,
			sha256: sha256Hex(text),
		})
		const manifest = buildManifest(
			[file("b.txt", "b"), file("a.txt", "a"), file("files/archive/x.gz", "x")],
			[{ name: "users", rows: 2 }],
			[componentOf("storedFiles", [file("files/archive/x.gz", "x")], "included", null)],
			new Date("2026-11-30T00:00:00Z")
		)
		expect(manifest.formatVersion).toBe(2)
		expect(manifest.files.map(entry => entry.path)).toEqual([
			"a.txt",
			"b.txt",
			"files/archive/x.gz",
		])
		expect(manifest.files[0]!.sha256).toBe(
			"ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb"
		)
		expect(manifest.tables).toEqual([{ name: "users", rows: 2 }])
		expect(manifest.components).toEqual([
			{ name: "storedFiles", status: "included", fileCount: 1, sizeBytes: 1, note: null },
		])
		// The API keeps only the count of stored files; manifest.json lists them all.
		expect(apiManifest(manifest).files.map(entry => entry.path)).toEqual(["a.txt", "b.txt"])
	})

	it("exports stored files except pending uploads and earlier turnovers", () => {
		expect(isExportedStoredKey("form-uploads/u1/a.pdf")).toBe(true)
		expect(isExportedStoredKey("announcements/x.png")).toBe(true)
		expect(isExportedStoredKey("deposit-slips/c1/s.jpg")).toBe(true)
		expect(isExportedStoredKey("archive/audit_log/1-2.jsonl.gz")).toBe(true)
		expect(isExportedStoredKey("form-uploads/pending/u1/a.pdf")).toBe(false)
		expect(isExportedStoredKey("turnover/1-20261130T000000Z.qsps-turnover")).toBe(false)
		expect(storedFileArchivePath("archive/a.gz")).toBe("files/archive/a.gz")
	})

	it("maps the release folder and never takes a real .env file", () => {
		expect(sourceDirArchivePath("qsps-v1.bundle")).toEqual({
			path: "source/qsps-v1.bundle",
			component: "source",
		})
		expect(sourceDirArchivePath("docs\\turnover\\README.md")).toEqual({
			path: "docs/turnover/README.md",
			component: "docs",
		})
		expect(sourceDirArchivePath("config/apps/backend/.env.example")).toEqual({
			path: "config/templates/apps/backend/.env.example",
			component: "config",
		})
		expect(sourceDirArchivePath("config/apps/backend/.env")).toBeNull()
		expect(sourceDirArchivePath("config/.env.production")).toBeNull()
		expect(sourceDirArchivePath("../etc/passwd")).toBeNull()
		expect(isSecretEnvFileName(".env.local")).toBe(true)
		expect(isSecretEnvFileName(".env.example")).toBe(false)
		expect(isSourceArchive("source/qsps-v1.bundle")).toBe(true)
		expect(isSourceArchive("source/qsps-v1.tar.gz")).toBe(true)
		expect(isSourceArchive("source/SOURCE.json")).toBe(false)
	})

	it("redacts secret-looking values in env templates and keeps the rest", () => {
		const template = [
			"# comment",
			"PORT=3000",
			"BETTER_AUTH_SECRET=change-me",
			'DATABASE_URL="postgres://qsps:qsps@localhost:5432/qsps"',
			"S3_SECRET_ACCESS_KEY=",
			"export SMS_API_TOKEN='abc'",
		].join("\n")
		expect(redactEnvTemplate(template).split("\n")).toEqual([
			"# comment",
			"PORT=3000",
			"BETTER_AUTH_SECRET=<redacted>",
			"DATABASE_URL=<redacted>",
			"S3_SECRET_ACCESS_KEY=",
			"export SMS_API_TOKEN=<redacted>",
		])
	})

	it("names the stored file by id and time", () => {
		expect(turnoverStorageKey(4, new Date("2026-11-30T06:35:55.123Z"))).toBe(
			"turnover/4-20261130T063555Z.qsps-turnover"
		)
	})

	it("builds a ZIP with one entry per file", () => {
		const zip = buildZip([
			{ name: "a.txt", data: Buffer.from("a") },
			{ name: "b.txt", data: Buffer.from("b") },
		])
		expect(zip.readUInt32LE(0)).toBe(0x04034b50)
		expect(zip.readUInt16LE(zip.length - 22 + 10)).toBe(2)
	})
})
