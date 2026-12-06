import { createHash } from "node:crypto"

import type { ImportEntity } from "@repo/contracts"

import type { db } from "@/common/database/database.client"

/**
 * The Reference Number rule of `isBookingReference` in @repo/contracts
 * (bookings.schema.ts): a new QSPS reference, or a legacy one. Copied, like
 * cashier.service.ts does, because Jest cannot load @repo/contracts' entry
 * (ESM-only oRPC); import-legacy.spec.ts checks the copies stay identical.
 * An imported reference outside this rule would make every API response that
 * carries the booking fail validation (500), so the importer refuses it.
 */
export const IMPORT_NEW_REFERENCE_PATTERN = /^QSPS-\d{6}-[A-Z0-9]{6}$/
export const IMPORT_LEGACY_REFERENCE_PATTERN =
	/^(?!QSPS-)(?=[^A-Z]*[A-Z])[A-Z0-9](?:[A-Z0-9._/-]{0,38}[A-Z0-9])?$/i

export function isImportableReference(value: string): boolean {
	return IMPORT_NEW_REFERENCE_PATTERN.test(value) || IMPORT_LEGACY_REFERENCE_PATTERN.test(value)
}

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
	| { entity: "code_mappings"; input: LegacyCodeMappingInput }
	| { entity: "bookings"; input: LegacyBookingItemInput }
	| { entity: "payments"; input: LegacyPaymentInput }
	| { entity: "documents"; input: LegacyDocumentInput }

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
	/** MIG-3: what legacy code mappings, bookings and payments are checked against. */
	legacy?: LegacyIndex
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
	categoryIdByCode: ReadonlyMap<string, number>,
	live?: LiveIndex,
	now: Date = new Date()
): Check<ValidRecord> {
	if (entity === "code_mappings") {
		const mapping = validateCodeMapping(raw, live?.legacy)
		return mapping.ok ? { ok: true, value: { entity, input: mapping.value } } : mapping
	}
	if (entity === "bookings") {
		const item = validateBookingItem(raw, live?.legacy, now)
		return item.ok ? { ok: true, value: { entity, input: item.value } } : item
	}
	if (entity === "payments") {
		const payment = validatePayment(raw, live?.legacy)
		return payment.ok ? { ok: true, value: { entity, input: payment.value } } : payment
	}
	if (entity === "documents") {
		const document = validateLegacyDocument(raw, live?.legacy, now)
		return document.ok ? { ok: true, value: { entity, input: document.value } } : document
	}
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
	if (entity !== "locations" && entity !== "services")
		return classifyLegacyRecords(entity, records, live)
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
		if (checked.value.entity !== "locations" && checked.value.entity !== "services")
			return result("invalid", "This entity is checked separately")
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

/** MIG-3: payments imported from the legacy system carry this provider code. */
export const LEGACY_PROVIDER_CODE = "legacy"
export const LEGACY_BOOKING_STATUSES = [
	"completed",
	"cancelled",
	"refunded",
	"forfeited",
	"rejected",
	"paid",
] as const
export const LEGACY_ITEM_STATUSES = ["booked", "issued", "rejected", "no_show"] as const
export const LEGACY_PAYMENT_STATUSES = ["succeeded", "refunded", "failed", "expired"] as const
export type LegacyBookingStatus = (typeof LEGACY_BOOKING_STATUSES)[number]
export type LegacyItemStatus = (typeof LEGACY_ITEM_STATUSES)[number]
export type LegacyPaymentStatus = (typeof LEGACY_PAYMENT_STATUSES)[number]

/** MIG-3: a legacy Service or Location code and the QSPS record it means. */
export interface LegacyCodeMappingInput {
	kind: "service" | "location"
	/** Stored uppercase. */
	legacyCode: string
	targetId: number
}

/** MIG-3: one item of a legacy Booking; rows of the same booking_legacy_id form one Booking. */
export interface LegacyBookingItemInput {
	rowLegacyId: string
	bookingLegacyId: string
	referenceNumber: string
	clientId: string
	status: LegacyBookingStatus
	bookedAt: Date
	serviceId: number
	locationId: number
	startsAt: Date
	endsAt: Date
	feeCentavos: number
	itemStatus: LegacyItemStatus
}

/** MIG-3: one legacy Payment of an imported Booking. */
export interface LegacyPaymentInput {
	legacyId: string
	bookingLegacyId: string
	reference: string
	channelCode: string
	amountCentavos: number
	status: LegacyPaymentStatus
	paidAt: Date
}

/** MIG-3: the live records legacy rows are resolved against. */
export interface LegacyIndex {
	serviceIdByCode: ReadonlyMap<string, number>
	locationIdByCode: ReadonlyMap<string, number>
	/** `${kind}:${LEGACY_CODE}` to the mapped id. */
	mappings: ReadonlyMap<string, number>
	/** Legacy code to id: a code mapping first, then the record's own legacy_id. */
	serviceIdByLegacyCode: ReadonlyMap<string, number>
	locationIdByLegacyCode: ReadonlyMap<string, number>
	userIdByLegacyId: ReadonlyMap<string, string>
	bookingIdByLegacyId: ReadonlyMap<string, number>
	/** Every Booking's Reference Number to its legacy_id (null for QSPS bookings). */
	bookingLegacyIdByReference: ReadonlyMap<string, string | null>
	paymentLegacyIds: ReadonlySet<string>
	paymentReferences: ReadonlySet<string>
	/** MIG-4: every document type QSPS knows; a legacy document must be one of them. */
	documentTypes?: ReadonlySet<string>
	/** MIG-4: legacy_id of every imported legacy document. */
	documentLegacyIds?: ReadonlySet<string>
	/** MIG-4: `${document_type}:${DOCUMENT NUMBER}` of every document to its legacy_id (null for QSPS documents). */
	documentLegacyIdByNumber?: ReadonlyMap<string, string | null>
}

/** MIG-4: the statuses a legacy document can arrive with. */
export const LEGACY_DOCUMENT_STATUSES = ["valid", "revoked"] as const
export type LegacyDocumentStatus = (typeof LEGACY_DOCUMENT_STATUSES)[number]

/** MIG-4: one document issued by the legacy system. */
export interface LegacyDocumentInput {
	legacyId: string
	documentType: string
	/** As printed; kept exactly as the old system had it. */
	documentNumber: string
	issuedAt: Date
	locationId: number
	status: LegacyDocumentStatus
	/** Last valid day (YYYY-MM-DD); null when it does not expire. */
	validUntil: string | null
	holderName: string
	/** YYYY-MM-DD; null when the old system did not record it. */
	holderBirthDate: string | null
}

const MS_PER_HOUR = 3_600_000
const MANILA_OFFSET_MS = 8 * MS_PER_HOUR
const LOCAL_DATE_TIME = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?$/
const ZONED_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

/** The Asia/Manila calendar day of an instant. */
export function manilaDay(date: Date): string {
	return new Date(date.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10)
}

/** `2025-03-14 09:30` (read as Asia/Manila) or ISO 8601 with a zone; null when not a real date. */
export function parseLegacyDateTime(value: string): Date | null {
	const local = LOCAL_DATE_TIME.exec(value)
	if (local) {
		const day = local[1] ?? ""
		const date = new Date(`${day}T${local[2] ?? ""}${local[3] ?? ":00"}+08:00`)
		return !Number.isNaN(date.getTime()) && manilaDay(date) === day ? date : null
	}
	if (!ZONED_DATE_TIME.test(value)) return null
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

function requiredDateTime(raw: RawRecord, key: string): Check<Date> {
	const value = textField(raw, key)
	if (value === "") return { ok: false, error: `${key} is required` }
	const date = parseLegacyDateTime(value)
	return date
		? { ok: true, value: date }
		: { ok: false, error: `${key} must be a date and time like 2025-03-14 09:30 (Asia/Manila)` }
}

function wholeCentavos(raw: RawRecord, key: string): Check<number> {
	const value = textField(raw, key)
	if (!/^\d+$/.test(value)) {
		return { ok: false, error: `${key} must be a whole number of centavos, 0 or more` }
	}
	const amount = Number(value)
	return amount > MAX_FEE_CENTAVOS
		? { ok: false, error: `${key} is too large` }
		: { ok: true, value: amount }
}

function oneOf<T extends string>(
	raw: RawRecord,
	key: string,
	allowed: readonly T[],
	fallback: T | null
): Check<T> {
	const value = textField(raw, key).toLowerCase()
	if (value === "" && fallback !== null) return { ok: true, value: fallback }
	return (allowed as readonly string[]).includes(value)
		? { ok: true, value: value as T }
		: { ok: false, error: `${key} must be one of ${allowed.join(", ")}` }
}

/** The row key of a code mapping: `${kind}:${LEGACY_CODE}`. */
export function mappingKeyOf(raw: RawRecord): string | null {
	const kind = textField(raw, "kind").toLowerCase()
	const code = textField(raw, "legacy_code").toUpperCase()
	return kind && code ? `${kind}:${code}` : null
}

export function validateCodeMapping(
	raw: RawRecord,
	legacy: LegacyIndex | undefined
): Check<LegacyCodeMappingInput> {
	const kind = textField(raw, "kind").toLowerCase()
	if (kind !== "service" && kind !== "location") {
		return { ok: false, error: 'kind must be "service" or "location"' }
	}
	const legacyCode = requiredText(raw, "legacy_code", 64)
	if (!legacyCode.ok) return legacyCode
	const qspsCode = requiredText(raw, "qsps_code", 32)
	if (!qspsCode.ok) return qspsCode
	const targets = kind === "service" ? legacy?.serviceIdByCode : legacy?.locationIdByCode
	const targetId = targets?.get(qspsCode.value.toUpperCase())
	if (targetId === undefined) {
		return { ok: false, error: `Unknown QSPS ${kind} code "${qspsCode.value}"` }
	}
	return { ok: true, value: { kind, legacyCode: legacyCode.value.toUpperCase(), targetId } }
}

export function validateBookingItem(
	raw: RawRecord,
	legacy: LegacyIndex | undefined,
	now: Date
): Check<LegacyBookingItemInput> {
	const rowLegacyId = requiredText(raw, "legacy_id", MAX_LEGACY_ID)
	if (!rowLegacyId.ok) return rowLegacyId
	const bookingLegacyId = requiredText(raw, "booking_legacy_id", MAX_LEGACY_ID)
	if (!bookingLegacyId.ok) return bookingLegacyId
	const referenceNumber = requiredText(raw, "reference_number", 40)
	if (!referenceNumber.ok) return referenceNumber
	if (!isImportableReference(referenceNumber.value)) {
		return {
			ok: false,
			error:
				"reference_number must be letters, digits and - . / _ (at least one letter, starting and ending with a letter or digit), or a QSPS-YYMMDD-XXXXXX reference",
		}
	}
	const clientLegacyId = requiredText(raw, "client_legacy_id", MAX_LEGACY_ID)
	if (!clientLegacyId.ok) return clientLegacyId
	const clientId = legacy?.userIdByLegacyId.get(clientLegacyId.value)
	if (!clientId) {
		return {
			ok: false,
			error: `Unknown client_legacy_id "${clientLegacyId.value}": import the client account first`,
		}
	}
	const status = oneOf(raw, "status", LEGACY_BOOKING_STATUSES, null)
	if (!status.ok) return status
	const bookedAt = requiredDateTime(raw, "booked_at")
	if (!bookedAt.ok) return bookedAt
	const serviceCode = requiredText(raw, "service_code", 64)
	if (!serviceCode.ok) return serviceCode
	const serviceId = legacy?.serviceIdByLegacyCode.get(serviceCode.value.toUpperCase())
	if (serviceId === undefined) {
		return {
			ok: false,
			error: `Unknown service_code "${serviceCode.value}": add it to the code mappings or import the service first`,
		}
	}
	const locationCode = requiredText(raw, "location_code", 64)
	if (!locationCode.ok) return locationCode
	const locationId = legacy?.locationIdByLegacyCode.get(locationCode.value.toUpperCase())
	if (locationId === undefined) {
		return {
			ok: false,
			error: `Unknown location_code "${locationCode.value}": add it to the code mappings or import the location first`,
		}
	}
	const startsAt = requiredDateTime(raw, "starts_at")
	if (!startsAt.ok) return startsAt
	const endsText = textField(raw, "ends_at")
	const endsAt =
		endsText === ""
			? new Date(startsAt.value.getTime() + MS_PER_HOUR)
			: parseLegacyDateTime(endsText)
	if (!endsAt || endsAt.getTime() <= startsAt.value.getTime()) {
		return { ok: false, error: "ends_at must be a date and time after starts_at" }
	}
	const fee = wholeCentavos(raw, "fee_centavos")
	if (!fee.ok) return fee
	const defaultItemStatus: LegacyItemStatus =
		status.value === "completed" ? "issued" : status.value === "rejected" ? "rejected" : "booked"
	const itemStatus = oneOf(raw, "item_status", LEGACY_ITEM_STATUSES, defaultItemStatus)
	if (!itemStatus.ok) return itemStatus
	if (status.value === "paid") {
		if (startsAt.value.getTime() <= now.getTime()) {
			return {
				ok: false,
				error:
					"A paid booking must be in the future; a past one is completed, cancelled, refunded, forfeited or rejected",
			}
		}
		if (itemStatus.value !== "booked") {
			return { ok: false, error: "A future paid booking's item_status must be booked" }
		}
	}
	return {
		ok: true,
		value: {
			rowLegacyId: rowLegacyId.value,
			bookingLegacyId: bookingLegacyId.value,
			referenceNumber: referenceNumber.value,
			clientId,
			status: status.value,
			bookedAt: bookedAt.value,
			serviceId,
			locationId,
			startsAt: startsAt.value,
			endsAt,
			feeCentavos: fee.value,
			itemStatus: itemStatus.value,
		},
	}
}

export function validatePayment(
	raw: RawRecord,
	legacy: LegacyIndex | undefined
): Check<LegacyPaymentInput> {
	const legacyId = requiredText(raw, "legacy_id", MAX_LEGACY_ID)
	if (!legacyId.ok) return legacyId
	const bookingLegacyId = requiredText(raw, "booking_legacy_id", MAX_LEGACY_ID)
	if (!bookingLegacyId.ok) return bookingLegacyId
	if (!legacy?.bookingIdByLegacyId.has(bookingLegacyId.value)) {
		return {
			ok: false,
			error: `Unknown booking_legacy_id "${bookingLegacyId.value}": import its booking first`,
		}
	}
	const reference = requiredText(raw, "reference", 100)
	if (!reference.ok) return reference
	const channel = requiredText(raw, "channel", 40)
	if (!channel.ok) return channel
	const amount = wholeCentavos(raw, "amount_centavos")
	if (!amount.ok) return amount
	const status = oneOf(raw, "status", LEGACY_PAYMENT_STATUSES, "succeeded")
	if (!status.ok) return status
	const paidAt = requiredDateTime(raw, "paid_at")
	if (!paidAt.ok) return paidAt
	return {
		ok: true,
		value: {
			legacyId: legacyId.value,
			bookingLegacyId: bookingLegacyId.value,
			reference: reference.value,
			channelCode: channel.value.toLowerCase(),
			amountCentavos: amount.value,
			status: status.value,
			paidAt: paidAt.value,
		},
	}
}

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** A real calendar date written YYYY-MM-DD, or null. */
export function calendarDate(value: string): string | null {
	const match = CALENDAR_DATE.exec(value)
	if (!match) return null
	const date = new Date(`${value}T00:00:00Z`)
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null
}

/** The key that makes a document number unique: its type and the number, uppercased. */
export function documentNumberKey(documentType: string, documentNumber: string): string {
	return `${documentType}:${documentNumber.trim().toUpperCase()}`
}

/**
 * MIG-4: one legacy issued document. The type must be a QSPS document type and
 * the issuing office must resolve through the code mappings (MIG-3), never
 * guessed. `issued_at` may be a date (read as midnight, Asia/Manila) or a date
 * and time.
 */
export function validateLegacyDocument(
	raw: RawRecord,
	legacy: LegacyIndex | undefined,
	now: Date
): Check<LegacyDocumentInput> {
	const legacyId = requiredText(raw, "legacy_id", MAX_LEGACY_ID)
	if (!legacyId.ok) return legacyId
	const documentType = requiredText(raw, "document_type", 64)
	if (!documentType.ok) return documentType
	const type = documentType.value.toLowerCase()
	if (!legacy?.documentTypes?.has(type)) {
		return {
			ok: false,
			error: `Unknown document_type "${documentType.value}": use a QSPS document type such as icv-record`,
		}
	}
	const documentNumber = requiredText(raw, "document_number", 100)
	if (!documentNumber.ok) return documentNumber
	const issuedText = textField(raw, "issued_at")
	if (issuedText === "") return { ok: false, error: "issued_at is required" }
	const issuedAt = calendarDate(issuedText)
		? new Date(`${issuedText}T00:00:00+08:00`)
		: parseLegacyDateTime(issuedText)
	if (!issuedAt) {
		return {
			ok: false,
			error:
				"issued_at must be a date like 2019-03-14, or a date and time like 2019-03-14 09:30 (Asia/Manila)",
		}
	}
	if (issuedAt.getTime() > now.getTime()) {
		return { ok: false, error: "issued_at cannot be in the future" }
	}
	const locationCode = requiredText(raw, "location_code", 64)
	if (!locationCode.ok) return locationCode
	const locationId = legacy.locationIdByLegacyCode.get(locationCode.value.toUpperCase())
	if (locationId === undefined) {
		return {
			ok: false,
			error: `Unknown location_code "${locationCode.value}": add it to the code mappings or import the location first`,
		}
	}
	const status = oneOf(raw, "status", LEGACY_DOCUMENT_STATUSES, "valid")
	if (!status.ok) return status
	const untilText = textField(raw, "valid_until")
	const validUntil = untilText === "" ? null : calendarDate(untilText)
	if (untilText !== "" && !validUntil) {
		return {
			ok: false,
			error: "valid_until must be a date like 2029-03-14, or blank when it does not expire",
		}
	}
	if (validUntil && validUntil < manilaDay(issuedAt)) {
		return { ok: false, error: "valid_until cannot be before the issue date" }
	}
	const holderName = requiredText(raw, "holder_name", 200)
	if (!holderName.ok) return holderName
	const birthText = textField(raw, "holder_birth_date")
	const holderBirthDate = birthText === "" ? null : calendarDate(birthText)
	if (birthText !== "" && (!holderBirthDate || holderBirthDate > manilaDay(now))) {
		return { ok: false, error: "holder_birth_date must be a past date like 1980-05-31, or blank" }
	}
	return {
		ok: true,
		value: {
			legacyId: legacyId.value,
			documentType: type,
			documentNumber: documentNumber.value,
			issuedAt,
			locationId,
			status: status.value,
			validUntil,
			holderName: holderName.value,
			holderBirthDate,
		},
	}
}

/**
 * MIG-3 dry-run for code mappings, bookings and payments, and MIG-4 for
 * legacy documents (type and number unique, in the file and against QSPS). Unresolved
 * references are invalid and name what is missing. Rows of one
 * booking_legacy_id must agree on its reference, client, status and date, and
 * list each Service once. Reference Numbers and payment references must be
 * unique, in the file and against QSPS.
 */
export function classifyLegacyRecords(
	entity: Exclude<ImportEntity, "locations" | "services" | "users">,
	records: readonly ParsedRecord[],
	live: LiveIndex
): ClassifiedRow[] {
	const legacy = live.legacy
	const now = new Date()
	const seen = new Map<string, number>()
	const groups = new Map<
		string,
		{ row: number; referenceNumber: string; clientId: string; status: string; bookedAt: number }
	>()
	const groupServices = new Map<string, Set<number>>()
	const referenceOwner = new Map<string, string>()

	return records.map((record, index) => {
		const rowNumber = index + 1
		const key = entity === "code_mappings" ? mappingKeyOf(record.raw) : legacyIdOf(record.raw)
		const result = (
			status: ClassifiedRow["status"],
			error: string | null = null
		): ClassifiedRow => ({
			rowNumber,
			legacyId: key,
			raw: record.raw,
			status,
			error,
		})
		if (record.parseError) return result("invalid", record.parseError)
		if (key !== null) {
			const first = seen.get(key)
			if (first !== undefined) {
				return result(
					"duplicate",
					entity === "code_mappings"
						? `Same kind and legacy_code as row ${first}`
						: `Same legacy_id as row ${first}`
				)
			}
			seen.set(key, rowNumber)
		}

		const checked = validateRecord(entity, record.raw, new Map(), live, now)
		if (!checked.ok) return result("invalid", checked.error)
		const value = checked.value

		if (value.entity === "code_mappings") {
			const mapped = legacy?.mappings.get(`${value.input.kind}:${value.input.legacyCode}`)
			if (mapped !== undefined && mapped !== value.input.targetId) {
				return result(
					"invalid",
					`${value.input.legacyCode} is already mapped to another ${value.input.kind}`
				)
			}
			return result("valid")
		}

		if (value.entity === "bookings") {
			const input = value.input
			const group = groups.get(input.bookingLegacyId)
			if (group) {
				if (
					group.referenceNumber !== input.referenceNumber ||
					group.clientId !== input.clientId ||
					group.status !== input.status ||
					group.bookedAt !== input.bookedAt.getTime()
				) {
					return result(
						"invalid",
						`Row ${group.row} has the same booking_legacy_id with a different reference_number, client, status or booked_at`
					)
				}
			} else {
				groups.set(input.bookingLegacyId, {
					row: rowNumber,
					referenceNumber: input.referenceNumber,
					clientId: input.clientId,
					status: input.status,
					bookedAt: input.bookedAt.getTime(),
				})
			}
			const servicesInBooking = groupServices.get(input.bookingLegacyId) ?? new Set<number>()
			if (servicesInBooking.has(input.serviceId)) {
				return result("invalid", "The same service is in this booking twice")
			}
			servicesInBooking.add(input.serviceId)
			groupServices.set(input.bookingLegacyId, servicesInBooking)
			const owner = referenceOwner.get(input.referenceNumber)
			if (owner !== undefined && owner !== input.bookingLegacyId) {
				return result("invalid", `reference_number is also used by booking ${owner} in this file`)
			}
			referenceOwner.set(input.referenceNumber, input.bookingLegacyId)
			const liveOwner = legacy?.bookingLegacyIdByReference.get(input.referenceNumber)
			if (liveOwner !== undefined && liveOwner !== input.bookingLegacyId) {
				return result("invalid", "reference_number is already used by another booking in QSPS")
			}
			return result("valid")
		}

		if (value.entity === "payments") {
			const input = value.input
			if (legacy?.paymentLegacyIds.has(input.legacyId)) return result("valid")
			const firstRow = referenceOwner.get(input.reference)
			if (firstRow !== undefined)
				return result("invalid", `reference is also used by row ${firstRow}`)
			referenceOwner.set(input.reference, String(rowNumber))
			if (legacy?.paymentReferences.has(input.reference)) {
				return result("invalid", "reference is already used by an imported payment")
			}
			return result("valid")
		}

		if (value.entity === "documents") {
			// MIG-4: already imported, so commit will skip it.
			const input = value.input
			if (legacy?.documentLegacyIds?.has(input.legacyId)) return result("valid")
			const numberKey = documentNumberKey(input.documentType, input.documentNumber)
			const firstRow = referenceOwner.get(numberKey)
			if (firstRow !== undefined) {
				return result(
					"invalid",
					`document_type and document_number are also used by row ${firstRow}`
				)
			}
			referenceOwner.set(numberKey, String(rowNumber))
			if (legacy?.documentLegacyIdByNumber?.has(numberKey)) {
				return result(
					"invalid",
					"document_number is already used by another document of this type in QSPS"
				)
			}
			return result("valid")
		}
		return result("invalid", "Unexpected entity")
	})
}

/** A payment row's amount and date as written in the file, for reconciliation; null when unreadable. */
export function legacyPaymentAmount(
	raw: RawRecord
): { amountCentavos: number; paidAt: Date } | null {
	const amount = wholeCentavos(raw, "amount_centavos")
	const paidAt = parseLegacyDateTime(textField(raw, "paid_at"))
	return amount.ok && paidAt ? { amountCentavos: amount.value, paidAt } : null
}

export interface DayTotal {
	day: string
	count: number
	amountCentavos: number
}

export function totalsByManilaDay(
	rows: readonly { amountCentavos: number; paidAt: Date }[]
): DayTotal[] {
	const byDay = new Map<string, DayTotal>()
	for (const row of rows) {
		const day = manilaDay(row.paidAt)
		const total = byDay.get(day) ?? { day, count: 0, amountCentavos: 0 }
		total.count += 1
		total.amountCentavos += row.amountCentavos
		byDay.set(day, total)
	}
	return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day))
}

export interface DayComparison {
	day: string
	source: DayTotal | null
	imported: DayTotal | null
	equal: boolean
}

/** MIG-3: payment counts and amounts per Manila day, in the file and as imported. */
export function reconcilePaymentTotals(
	source: readonly DayTotal[],
	imported: readonly DayTotal[]
): DayComparison[] {
	const days = [...new Set([...source, ...imported].map(total => total.day))].sort()
	return days.map(day => {
		const fromFile = source.find(total => total.day === day) ?? null
		const fromDb = imported.find(total => total.day === day) ?? null
		return {
			day,
			source: fromFile,
			imported: fromDb,
			equal:
				fromFile?.count === fromDb?.count && fromFile?.amountCentavos === fromDb?.amountCentavos,
		}
	})
}
