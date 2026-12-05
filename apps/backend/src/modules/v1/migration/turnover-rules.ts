import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"

import type {
	TurnoverComponent,
	TurnoverComponentName,
	TurnoverManifest,
	TurnoverManifestFile,
} from "@repo/contracts"

/**
 * Bumped when the archive layout changes; recorded in manifest.json.
 * 1: database, OpenAPI and config in a QSPSTRN1 file.
 * 2 (RON-245): adds stored files, the source bundle, system docs and env
 * templates, with a per-part status, in a streamed QSPSTRN2 file.
 */
export const TURNOVER_FORMAT_VERSION = 2
/** First bytes of a format 1 encrypted turnover file (format 2: turnover-crypto.ts). */
const MAGIC = Buffer.from("QSPSTRN1", "ascii")
const IV_BYTES = 12
const TAG_BYTES = 16

/** BOQ's key: 32 random bytes in base64 (openssl rand -base64 32). */
export function parseTurnoverKey(base64: string | undefined): Buffer {
	if (!base64) throw new Error("TURNOVER_EXPORT_KEY is not set")
	const key = Buffer.from(base64, "base64")
	if (key.length !== 32 || key.toString("base64") !== base64) {
		throw new Error("TURNOVER_EXPORT_KEY must be 32 random bytes in base64")
	}
	return key
}

/**
 * The encrypted file: "QSPSTRN1", a 12-byte IV, the 16-byte GCM tag, then the
 * ZIP encrypted with AES-256-GCM. The magic is authenticated too.
 */
export function encryptArchive(plain: Uint8Array, key: Buffer): Buffer {
	const iv = randomBytes(IV_BYTES)
	const cipher = createCipheriv("aes-256-gcm", key, iv)
	cipher.setAAD(MAGIC)
	const body = Buffer.concat([cipher.update(plain), cipher.final()])
	return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body])
}

/** Opens a file made by encryptArchive; throws on a wrong key or any change to the file. */
export function decryptArchive(file: Uint8Array, key: Buffer): Buffer {
	const data = Buffer.from(file)
	if (
		data.length < MAGIC.length + IV_BYTES + TAG_BYTES ||
		!data.subarray(0, MAGIC.length).equals(MAGIC)
	) {
		throw new Error("This is not a QSPS turnover file")
	}
	const iv = data.subarray(MAGIC.length, MAGIC.length + IV_BYTES)
	const tag = data.subarray(MAGIC.length + IV_BYTES, MAGIC.length + IV_BYTES + TAG_BYTES)
	const decipher = createDecipheriv("aes-256-gcm", key, iv)
	decipher.setAAD(MAGIC)
	decipher.setAuthTag(tag)
	return Buffer.concat([
		decipher.update(data.subarray(MAGIC.length + IV_BYTES + TAG_BYTES)),
		decipher.final(),
	])
}

export function sha256Hex(data: string | Uint8Array): string {
	return createHash("sha256").update(data).digest("hex")
}

/** turnover/<id>-<UTC stamp>.qsps-turnover */
export function turnoverStorageKey(id: number, now: Date): string {
	const stamp = now
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d+Z$/, "Z")
	return `turnover/${id}-${stamp}.qsps-turnover`
}

/** A Postgres identifier, always quoted. */
export function quoteIdent(name: string): string {
	return `"${name.replace(/"/g, '""')}"`
}

/** One value in COPY text format: \N for null; backslash, tab and line breaks escaped. */
export function copyValue(value: string | null): string {
	if (value === null) return "\\N"
	return value
		.replace(/\\/g, "\\\\")
		.replace(/\t/g, "\\t")
		.replace(/\n/g, "\\n")
		.replace(/\r/g, "\\r")
}

/** A COPY ... FROM stdin block that psql loads, ending with \. */
export function copyBlock(table: string, columns: string[], rows: (string | null)[][]): string {
	const head = `COPY ${quoteIdent(table)} (${columns.map(quoteIdent).join(", ")}) FROM stdin;\n`
	const body = rows.map(row => row.map(copyValue).join("\t")).join("\n")
	return `${head}${body}${rows.length > 0 ? "\n" : ""}\\.\n\n`
}

function csvCell(value: string | null): string {
	if (value === null) return ""
	return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** RFC 4180 CSV with a header row. Null and empty both export as an empty cell. */
export function csvDocument(columns: string[], rows: (string | null)[][]): string {
	return `${[columns, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n")}\r\n`
}

export interface LocationExportRow {
	id: number
	legacyId: string | null
	code: string
	name: string
	address: string
	region: string
	isActive: boolean
}

export interface ServiceExportRow {
	id: number
	legacyId: string | null
	categoryCode: string
	code: string
	name: string
	feeCentavos: number
	requiresApproval: boolean
	isActive: boolean
}

/**
 * Locations in the MIG-1 staging layout. legacy_id keeps an imported record's
 * own id; a record created in QSPS gets QSPS-L-<id>, stable across exports.
 */
export function locationsStagingCsv(rows: LocationExportRow[]): string {
	return csvDocument(
		["legacy_id", "code", "name", "address", "region", "is_active"],
		rows.map(row => [
			row.legacyId ?? `QSPS-L-${row.id}`,
			row.code,
			row.name,
			row.address,
			row.region,
			String(row.isActive),
		])
	)
}

/** Services in the MIG-1 staging layout; QSPS-S-<id> for records created in QSPS. */
export function servicesStagingCsv(rows: ServiceExportRow[]): string {
	return csvDocument(
		[
			"legacy_id",
			"category_code",
			"code",
			"name",
			"fee_centavos",
			"requires_approval",
			"is_active",
		],
		rows.map(row => [
			row.legacyId ?? `QSPS-S-${row.id}`,
			row.categoryCode,
			row.code,
			row.name,
			String(row.feeCentavos),
			String(row.requiresApproval),
			String(row.isActive),
		])
	)
}

/** Settings the app reads outside env.config.ts, listed so the export shows them too. */
export const EXTRA_CONFIG_KEYS = [
	"SMTP_HOST",
	"SMTP_PORT",
	"SMTP_USER",
	"SMTP_PASS",
	"SMTP_SECURE",
	"MAIL_FROM",
	"EMAIL_VERIFICATION_ENABLED",
	"EMAIL_VERIFICATION_REQUIRED",
	"AUTH_RATE_LIMIT_WINDOW",
	"AUTH_RATE_LIMIT_MAX",
	"AUTH_SESSION_IDLE_HOURS",
	"CAPTCHA_SECRET_KEY",
	"BETTER_AUTH_COOKIE_DOMAIN",
	"SMS_PROVIDER",
	"SMS_API_URL",
	"SMS_API_TOKEN",
	"SMS_SENDER_NAME",
	"PUSH_PROVIDER",
	"FCM_PROJECT_ID",
	"FCM_CLIENT_EMAIL",
	"FCM_PRIVATE_KEY",
	"TURNOVER_EXPORT_KEY",
] as const

const SECRET_NAME = /SECRET|PASSWORD|PASS|TOKEN|KEY|DSN|CREDENTIAL|PRIVATE/i
const ALWAYS_SECRET = new Set(["DATABASE_URL", "REDIS_URL"])
/** Names that match the secret words but hold plain settings. */
const NEVER_SECRET = new Set(["AUTH_STAFF_PASSWORD_MAX_AGE_DAYS", "REDIS_KEY_PREFIX"])
/** A URL carrying a user and password, such as postgres://user:pass@host. */
const URL_WITH_PASSWORD = /:\/\/[^/\s:@]+:[^@\s]+@/

export function isSecretSetting(name: string, value: string): boolean {
	if (URL_WITH_PASSWORD.test(value) || ALWAYS_SECRET.has(name)) return true
	return !NEVER_SECRET.has(name) && SECRET_NAME.test(name)
}

/** config.env: every setting by name, secrets replaced by <redacted>, unset ones commented. */
export function redactedConfig(values: Record<string, string | undefined>): string {
	const lines = [
		"# QSPS configuration at export time. Secrets are redacted: set your own values.",
		"",
	]
	for (const name of Object.keys(values).sort()) {
		const value = values[name]
		if (value === undefined || value === "") {
			lines.push(`# ${name} is not set`)
		} else if (isSecretSetting(name, value)) {
			lines.push(`${name}=<redacted>`)
		} else {
			lines.push(`${name}=${/[\s"'#=]/.test(value) ? JSON.stringify(value) : value}`)
		}
	}
	return `${lines.join("\n")}\n`
}

/**
 * Storage folders whose files go into the turnover under files/<key>: form
 * and questionnaire uploads (FRM-2), announcement media (ANN), deposit slips
 * (PAY) and OPS-4 archive files. A new kind of stored file adds its folder here.
 */
export const STORED_FILE_PREFIXES = [
	"form-uploads/",
	"announcements/",
	"deposit-slips/",
	"archive/",
] as const

/** Never exported: uploads no record points to yet (cleaned up daily), and earlier turnovers. */
export const EXCLUDED_STORED_PREFIXES = ["form-uploads/pending/", "turnover/"] as const

export function isExportedStoredKey(key: string): boolean {
	return (
		STORED_FILE_PREFIXES.some(prefix => key.startsWith(prefix)) &&
		!EXCLUDED_STORED_PREFIXES.some(prefix => key.startsWith(prefix))
	)
}

/** Where a stored file sits in the archive. */
export function storedFileArchivePath(key: string): string {
	return `files/${key}`
}

/**
 * True for a file name that may hold real secrets: .env, .env.local,
 * .env.production and the like. Templates (.env.example) are allowed.
 */
export function isSecretEnvFileName(name: string): boolean {
	return /^\.env(\..+)?$/i.test(name) && !/\.example$/i.test(name)
}

/**
 * An env template with anything secret-looking blanked: a KEY=value line whose
 * name or value looks secret keeps its name and gets <redacted>.
 */
export function redactEnvTemplate(text: string): string {
	return text
		.split(/\r?\n/)
		.map(line => {
			const match = /^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
			if (!match) return line
			const [, lead, name, raw] = match as unknown as [string, string, string, string]
			const value = raw.trim().replace(/^(["'])(.*)\1$/, "$2")
			if (value === "" || !isSecretSetting(name, value)) return line
			return `${lead}${name}=<redacted>`
		})
		.join("\n")
}

/** Where a file of the release folder (TURNOVER_SOURCE_DIR) goes in the archive, and which part it is. */
export function sourceDirArchivePath(
	relative: string
): { path: string; component: "source" | "docs" | "config" } | null {
	const posix = relative.split("\\").join("/")
	const segments = posix.split("/")
	if (segments.some(segment => segment === "" || segment === "." || segment === "..")) return null
	if (segments.some(isSecretEnvFileName)) return null
	if (segments[0] === "docs" && segments.length > 1) {
		return { path: posix, component: "docs" }
	}
	if (segments[0] === "config" && segments.length > 1) {
		return { path: `config/templates/${segments.slice(1).join("/")}`, component: "config" }
	}
	return { path: `source/${posix}`, component: "source" }
}

/** True for the files that make the source part complete: a git bundle or a source snapshot. */
export function isSourceArchive(path: string): boolean {
	return /^source\/[^/]+\.(bundle|tar\.gz|tgz|zip)$/i.test(path)
}

/** What to do when the release folder cannot be used; follows the reason. */
export const SOURCE_MISSING_HELP =
	"Build the release folder with scripts/turnover/build-source-bundle.sh, mount it on the server, set TURNOVER_SOURCE_DIR to it and build a new archive; or hand over the repository separately (docs/turnover/README.md)."

/** The text placed in source/ or docs/ when that part is missing, so the gap is visible in the archive itself. */
export function missingPartText(part: "source" | "docs", reason: string): string {
	return [
		`QSPS turnover: the ${part === "source" ? "source code" : "system documentation"} is NOT in this archive.`,
		"",
		reason,
		"",
		'See docs/turnover/README.md, section "Source code and system docs".',
		"",
	].join("\n")
}

/** One part's totals and status. */
export function componentOf(
	name: TurnoverComponentName,
	files: Pick<TurnoverManifestFile, "sizeBytes">[],
	status: TurnoverComponent["status"],
	note: string | null
): TurnoverComponent {
	return {
		name,
		status,
		fileCount: files.length,
		sizeBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
		note,
	}
}

/** manifest.json: each file's size and sha256, the rows per table, and each part's status. */
export function buildManifest(
	files: TurnoverManifestFile[],
	tables: { name: string; rows: number }[],
	components: TurnoverComponent[],
	createdAt: Date
): TurnoverManifest {
	return {
		formatVersion: TURNOVER_FORMAT_VERSION,
		createdAt: createdAt.toISOString(),
		files: [...files].sort((a, b) => a.path.localeCompare(b.path)),
		tables: [...tables].sort((a, b) => a.name.localeCompare(b.name)),
		components,
	}
}

/** The manifest kept with the export row and shown in the app: stored files are only counted. */
export function apiManifest(manifest: TurnoverManifest): TurnoverManifest {
	return { ...manifest, files: manifest.files.filter(file => !file.path.startsWith("files/")) }
}
