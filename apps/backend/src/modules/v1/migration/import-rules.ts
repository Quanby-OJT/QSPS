import { createHash } from "node:crypto"

import type { ImportEntity } from "@repo/contracts"

import type { db } from "@/common/database/database.client"

/** A transaction (or savepoint) handle, as passed to db.transaction callbacks. */
export type DbTx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0]

export type FileFormat = "csv" | "jsonl"
export type RawRecord = Record<string, unknown>

/** One record as read from the file; parseError when the record itself could not be read. */
export interface ParsedRecord {
	raw: RawRecord
	parseError?: string
}

export interface LegacyLocationInput {
	legacyId: string
	code: string
	name: string
	address: string
	region: string
	isActive: boolean
}

export interface LegacyServiceInput {
	legacyId: string
	serviceCategoryId: number
	code: string
	name: string
	feeCentavos: number
	requiresApproval: boolean
	isActive: boolean
}

/** MIG-2: one legacy client account. No password is ever read from the legacy record. */
export interface LegacyUserInput {
	legacyId: string
	name: string
	/** Lowercased; null when the client has only a mobile number. */
	email: string | null
	/** The legacy system marked the email verified (only kept with an email). */
	emailVerified: boolean
	mobile: string | null
	birthDate: string | null
	gender: string | null
	nationality: string | null
}

export type ValidRecord =
	| { entity: "locations"; input: LegacyLocationInput }
	| { entity: "services"; input: LegacyServiceInput }
	| { entity: "users"; input: LegacyUserInput }

/** What an owning service's importLegacy did with one record. */
export interface LegacyImportOutcome {
	outcome: "imported" | "skipped"
	targetId: string
}

export type Check<T> = { ok: true; value: T } | { ok: false; error: string }

/** What the live tables already hold, so the dry-run reports conflicts before commit. */
export interface LiveIndex {
	legacyIds: ReadonlySet<string>
	codes: ReadonlySet<string>
	/** `${serviceCategoryId}:${name}` of every live service. */
	serviceNames: ReadonlySet<string>
	/** MIG-2: lowercased emails of every account. */
	emails?: ReadonlySet<string>
	/** MIG-2: last ten digits of every account's mobile number. */
	mobileKeys?: ReadonlySet<string>
}

export interface ClassifiedRow {
	rowNumber: number
	legacyId: string | null
	raw: RawRecord
	status: "valid" | "invalid" | "duplicate" | "review"
	error: string | null
}

const MAX_LEGACY_ID = 100
const MAX_FEE_CENTAVOS = 2_147_483_647

export function fileFormatOf(fileName: string): FileFormat | null {
	const lower = fileName.toLowerCase()
	if (lower.endsWith(".csv")) return "csv"
	if (lower.endsWith(".jsonl") || lower.endsWith(".ndjson")) return "jsonl"
	return null
}

export function sha256Hex(data: string | Uint8Array): string {
	return createHash("sha256").update(data).digest("hex")
}

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes, CRLF or LF. */
export function parseCsvRows(text: string): string[][] {
	const rows: string[][] = []
	let row: string[] = []
	let field = ""
	let quoted = false
	for (let i = 0; i < text.length; i++) {
		const ch = text[i]!
		if (quoted) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					field += '"'
					i++
				} else {
					quoted = false
				}
			} else {
				field += ch
			}
			continue
		}
		if (ch === '"') {
			quoted = true
		} else if (ch === ",") {
			row.push(field)
			field = ""
		} else if (ch === "\n" || ch === "\r") {
			if (ch === "\r" && text[i + 1] === "\n") i++
			row.push(field)
			rows.push(row)
			row = []
			field = ""
		} else {
			field += ch
		}
	}
	if (field !== "" || row.length > 0) {
		row.push(field)
		rows.push(row)
	}
	return rows.filter(cells => !(cells.length === 1 && cells[0]!.trim() === ""))
}

function stripBom(text: string): string {
	return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/**
 * Reads a staging file into records. CSV: the first row names the columns
 * (case ignored). JSON Lines: one JSON object per line. Blank lines are skipped.
 */
export function parseStagingFile(
	text: string,
	format: FileFormat
): { records: ParsedRecord[]; error?: string } {
	const body = stripBom(text)
	if (format === "csv") {
		const rows = parseCsvRows(body)
		if (rows.length === 0) return { records: [], error: "The file is empty" }
		const header = rows[0]!.map(name => name.trim().toLowerCase())
		if (header.some(name => name === "")) {
			return { records: [], error: "Every column in the header row needs a name" }
		}
		const records = rows.slice(1).map((cells): ParsedRecord => {
			const raw: RawRecord = {}
			header.forEach((name, i) => {
				raw[name] = cells[i] ?? ""
			})
			return cells.length > header.length
				? {
						raw,
						parseError: `Has ${cells.length} values but the header has ${header.length} columns`,
					}
				: { raw }
		})
		return { records }
	}

	const records: ParsedRecord[] = []
	for (const line of body.split(/\r?\n/)) {
		if (line.trim() === "") continue
		try {
			const value: unknown = JSON.parse(line)
			if (value !== null && typeof value === "object" && !Array.isArray(value)) {
				records.push({ raw: value as RawRecord })
			} else {
				records.push({ raw: { line }, parseError: "The line is not a JSON object" })
			}
		} catch {
			records.push({ raw: { line }, parseError: "The line is not valid JSON" })
		}
	}
	return { records }
}

function textField(raw: RawRecord, key: string): string {
	const value = raw[key]
	if (typeof value === "string") return value.trim()
	if (typeof value === "number" || typeof value === "boolean") return String(value)
	return ""
}

/** true/false, 1/0, yes/no (case ignored); blank gives the fallback; anything else null. */
function flagField(raw: RawRecord, key: string, fallback: boolean): boolean | null {
	const value = textField(raw, key).toLowerCase()
	if (value === "") return fallback
	if (["true", "1", "yes", "y"].includes(value)) return true
	if (["false", "0", "no", "n"].includes(value)) return false
	return null
}

function requiredText(raw: RawRecord, key: string, max: number): Check<string> {
	const value = textField(raw, key)
	if (value === "") return { ok: false, error: `${key} is required` }
	if (value.length > max) return { ok: false, error: `${key} must be ${max} characters or fewer` }
	return { ok: true, value }
}

export function legacyIdOf(raw: RawRecord): string | null {
	const value = textField(raw, "legacy_id")
	return value === "" ? null : value
}

export function validateLocation(raw: RawRecord): Check<LegacyLocationInput> {
	const legacyId = requiredText(raw, "legacy_id", MAX_LEGACY_ID)
	if (!legacyId.ok) return legacyId
	const code = requiredText(raw, "code", 32)
	if (!code.ok) return code
	const name = requiredText(raw, "name", 150)
	if (!name.ok) return name
	const address = requiredText(raw, "address", 500)
	if (!address.ok) return address
	const region = requiredText(raw, "region", 120)
	if (!region.ok) return region
	const isActive = flagField(raw, "is_active", true)
	if (isActive === null) return { ok: false, error: "is_active must be true or false" }
	return {
		ok: true,
		value: {
			legacyId: legacyId.value,
			code: code.value.toUpperCase(),
			name: name.value,
			address: address.value,
			region: region.value,
			isActive,
		},
	}
}

export function validateService(
	raw: RawRecord,
	categoryIdByCode: ReadonlyMap<string, number>
): Check<LegacyServiceInput> {
	const legacyId = requiredText(raw, "legacy_id", MAX_LEGACY_ID)
	if (!legacyId.ok) return legacyId
	const categoryCode = requiredText(raw, "category_code", 64)
	if (!categoryCode.ok) return categoryCode
	const serviceCategoryId = categoryIdByCode.get(categoryCode.value.toLowerCase())
	if (serviceCategoryId === undefined) {
		return { ok: false, error: `Unknown category_code "${categoryCode.value}"` }
	}
	const code = requiredText(raw, "code", 32)
	if (!code.ok) return code
	const name = requiredText(raw, "name", 150)
	if (!name.ok) return name
	const fee = textField(raw, "fee_centavos")
	if (!/^\d+$/.test(fee)) {
		return { ok: false, error: "fee_centavos must be a whole number of centavos, 0 or more" }
	}
	const feeCentavos = Number(fee)
	if (feeCentavos > MAX_FEE_CENTAVOS) return { ok: false, error: "fee_centavos is too large" }
	const requiresApproval = flagField(raw, "requires_approval", false)
	if (requiresApproval === null) {
		return { ok: false, error: "requires_approval must be true or false" }
	}
	const isActive = flagField(raw, "is_active", true)
	if (isActive === null) return { ok: false, error: "is_active must be true or false" }
	return {
		ok: true,
		value: {
			legacyId: legacyId.value,
			serviceCategoryId,
			code: code.value.toUpperCase(),
			name: name.value,
			feeCentavos,
			requiresApproval,
			isActive,
		},
	}
}

export function validateRecord(
	entity: ImportEntity,
	raw: RawRecord,
	categoryIdByCode: ReadonlyMap<string, number>
): Check<ValidRecord> {
	if (entity === "users") {
		const user = validateUser(raw)
		return user.ok ? { ok: true, value: { entity, input: user.value } } : user
	}
	if (entity === "locations") {
		const checked = validateLocation(raw)
		return checked.ok ? { ok: true, value: { entity, input: checked.value } } : checked
	}
	const checked = validateService(raw, categoryIdByCode)
	return checked.ok ? { ok: true, value: { entity, input: checked.value } } : checked
}

/**
 * Flow F step 2: every record gets a status. `duplicate` when an earlier row has
 * the same legacy_id; `invalid` when a field fails its rule, a reference is
 * unknown, or the code or name clashes with another row or a live record. A
 * record whose legacy_id is already live is valid: commit skips it.
 */
export function classifyRecords(
	entity: ImportEntity,
	records: readonly ParsedRecord[],
	live: LiveIndex,
	categoryIdByCode: ReadonlyMap<string, number>
): ClassifiedRow[] {
	if (entity === "users") return classifyUserRecords(records, live)
	const seenLegacy = new Map<string, number>()
	const seenCode = new Map<string, number>()
	const seenName = new Map<string, number>()
	const noun = entity === "locations" ? "location" : "service"

	return records.map((record, index) => {
		const rowNumber = index + 1
		const legacyId = legacyIdOf(record.raw)
		const result = (
			status: ClassifiedRow["status"],
			error: string | null = null
		): ClassifiedRow => ({
			rowNumber,
			legacyId,
			raw: record.raw,
			status,
			error,
		})

		if (record.parseError) return result("invalid", record.parseError)
		if (legacyId !== null) {
			const first = seenLegacy.get(legacyId)
			if (first !== undefined) return result("duplicate", `Same legacy_id as row ${first}`)
			seenLegacy.set(legacyId, rowNumber)
		}

		const checked = validateRecord(entity, record.raw, categoryIdByCode)
		if (!checked.ok) return result("invalid", checked.error)
		if (checked.value.entity === "users")
			return result("invalid", "Client accounts are checked separately")
		const { input } = checked.value

		const codeRow = seenCode.get(input.code)
		if (codeRow !== undefined)
			return result("invalid", `Code "${input.code}" is also used by row ${codeRow}`)
		seenCode.set(input.code, rowNumber)

		const nameKey =
			checked.value.entity === "services"
				? `${checked.value.input.serviceCategoryId}:${checked.value.input.name}`
				: null
		if (nameKey !== null) {
			const nameRow = seenName.get(nameKey)
			if (nameRow !== undefined) {
				return result(
					"invalid",
					`A service named "${input.name}" in this category is also in row ${nameRow}`
				)
			}
			seenName.set(nameKey, rowNumber)
		}

		if (live.legacyIds.has(input.legacyId)) return result("valid")
		if (live.codes.has(input.code)) {
			return result("invalid", `Code "${input.code}" is already used by an existing ${noun}`)
		}
		if (nameKey !== null && live.serviceNames.has(nameKey)) {
			return result("invalid", `A service named "${input.name}" already exists in this category`)
		}
		return result("valid")
	})
}

/** sha256 over the imported and skipped records, one JSON line each, in row order. */
export function importedChecksum(raws: readonly RawRecord[]): string {
	return sha256Hex(raws.map(raw => JSON.stringify(raw)).join("\n"))
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
/** Column names that look like credentials. Never kept from a legacy record (MIG-2). */
const SECRET_COLUMN = /pass|hash|salt|secret|token|otp/i

/** The record without any credential-like column, so no legacy password hash is ever stored. */
export function withoutSecrets(raw: RawRecord): RawRecord {
	return Object.fromEntries(Object.entries(raw).filter(([key]) => !SECRET_COLUMN.test(key)))
}

/** The last ten digits of a mobile number, so 0917..., 917... and +63917... match. Null when too short. */
export function mobileKeyOf(mobile: string): string | null {
	const digits = mobile.replace(/\D/g, "")
	return digits.length >= 10 ? digits.slice(-10) : null
}

function optionalText(raw: RawRecord, key: string, max: number): Check<string | null> {
	const value = textField(raw, key)
	if (value === "") return { ok: true, value: null }
	if (value.length > max) return { ok: false, error: `${key} must be ${max} characters or fewer` }
	return { ok: true, value }
}

function isPastCalendarDate(value: string): boolean {
	if (!DATE_PATTERN.test(value)) return false
	const date = new Date(`${value}T00:00:00Z`)
	return (
		!Number.isNaN(date.getTime()) &&
		date.toISOString().slice(0, 10) === value &&
		date.getTime() <= Date.now()
	)
}

/** MIG-2: one legacy client. Needs an email or a mobile number; any password column is ignored. */
export function validateUser(raw: RawRecord): Check<LegacyUserInput> {
	const legacyId = requiredText(raw, "legacy_id", MAX_LEGACY_ID)
	if (!legacyId.ok) return legacyId
	const name = requiredText(raw, "name", 150)
	if (!name.ok) return name
	const email = optionalText(raw, "email", 254)
	if (!email.ok) return email
	const address = email.value === null ? null : email.value.toLowerCase()
	if (address !== null && (!EMAIL_PATTERN.test(address) || address.endsWith(".invalid"))) {
		return { ok: false, error: "email is not a valid address" }
	}
	const emailVerified = flagField(raw, "email_verified", false)
	if (emailVerified === null) return { ok: false, error: "email_verified must be true or false" }
	const mobile = optionalText(raw, "mobile", 20)
	if (!mobile.ok) return mobile
	if (mobile.value !== null && mobileKeyOf(mobile.value) === null) {
		return { ok: false, error: "mobile must have at least 10 digits" }
	}
	if (address === null && mobile.value === null) {
		return { ok: false, error: "A client needs an email or a mobile number" }
	}
	const birthDate = optionalText(raw, "birth_date", 32)
	if (!birthDate.ok) return birthDate
	if (birthDate.value !== null && !isPastCalendarDate(birthDate.value)) {
		return { ok: false, error: "birth_date must be a past date in YYYY-MM-DD form" }
	}
	const gender = optionalText(raw, "gender", 50)
	if (!gender.ok) return gender
	const nationality = optionalText(raw, "nationality", 100)
	if (!nationality.ok) return nationality
	return {
		ok: true,
		value: {
			legacyId: legacyId.value,
			name: name.value,
			email: address,
			emailVerified: address !== null && emailVerified,
			mobile: mobile.value,
			birthDate: birthDate.value,
			gender: gender.value,
			nationality: nationality.value,
		},
	}
}

/**
 * MIG-2 dry-run for client accounts. Rows are never merged: every row that
 * shares an email or mobile number with another row, and every row whose
 * email or mobile already belongs to a QSPS account, is held as `review` for
 * a manual decision. A legacy_id already imported stays valid: commit skips it.
 */
export function classifyUserRecords(
	records: readonly ParsedRecord[],
	live: LiveIndex
): ClassifiedRow[] {
	const seenLegacy = new Map<string, number>()
	const drafts = records.map((record, index) => {
		const rowNumber = index + 1
		const legacyId = legacyIdOf(record.raw)
		const row = (status: ClassifiedRow["status"], error: string | null = null): ClassifiedRow => ({
			rowNumber,
			legacyId,
			raw: record.raw,
			status,
			error,
		})
		if (record.parseError) return { row: row("invalid", record.parseError), input: null }
		if (legacyId !== null) {
			const earlier = seenLegacy.get(legacyId)
			if (earlier !== undefined) {
				return { row: row("duplicate", `Same legacy_id as row ${earlier}`), input: null }
			}
			seenLegacy.set(legacyId, rowNumber)
		}
		const checked = validateUser(record.raw)
		if (!checked.ok) return { row: row("invalid", checked.error), input: null }
		return { row: row("valid"), input: checked.value }
	})

	const byEmail = new Map<string, number[]>()
	const byMobile = new Map<string, number[]>()
	const add = (map: Map<string, number[]>, key: string, rowNumber: number) => {
		map.set(key, [...(map.get(key) ?? []), rowNumber])
	}
	for (const { row, input } of drafts) {
		if (!input || live.legacyIds.has(input.legacyId)) continue
		if (input.email) add(byEmail, input.email, row.rowNumber)
		const key = input.mobile ? mobileKeyOf(input.mobile) : null
		if (key) add(byMobile, key, row.rowNumber)
	}

	return drafts.map(({ row, input }) => {
		if (!input || live.legacyIds.has(input.legacyId)) return row
		const review = (error: string): ClassifiedRow => ({ ...row, status: "review", error })
		const others = (rows: number[] | undefined) => (rows ?? []).filter(n => n !== row.rowNumber)
		const key = input.mobile ? mobileKeyOf(input.mobile) : null
		const sameEmail = input.email ? others(byEmail.get(input.email)) : []
		if (sameEmail.length > 0) return review(`Same email as row ${sameEmail.join(", ")}`)
		const sameMobile = key ? others(byMobile.get(key)) : []
		if (sameMobile.length > 0) return review(`Same mobile number as row ${sameMobile.join(", ")}`)
		if (input.email && live.emails?.has(input.email)) {
			return review("Email belongs to an existing QSPS account")
		}
		if (key && live.mobileKeys?.has(key)) {
			return review("Mobile number belongs to an existing QSPS account")
		}
		return row
	})
}
