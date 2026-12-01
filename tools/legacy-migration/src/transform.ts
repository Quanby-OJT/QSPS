import {
	LEGACY_VALUE_MAPS,
	type LegacyBookingItemRow,
	type LegacyCertificateRow,
	type LegacyClientRow,
	type LegacyPaymentRow,
} from "./legacy-schema"

/**
 * MIG-5: legacy rows to staging records, in the layouts of
 * docs/migration/README.md. Pure functions, so they are tested without a
 * database. A row that cannot be mapped without guessing is returned as
 * `unmapped` with the reason; the extraction writes it to unmapped.csv and
 * leaves it out of the staging file.
 */

export type StagingRecord = Record<string, string>

export type Mapped =
	| { ok: true; record: StagingRecord }
	| { ok: false; legacyId: string; reason: string }

const unmapped = (legacyId: string, reason: string): Mapped => ({ ok: false, legacyId, reason })

function lookup(map: Readonly<Record<string, string>>, value: string | null): string | null {
	if (value === null) return null
	return map[value.trim().toUpperCase()] ?? null
}

/** "1500.00" or "1500.5" pesos to whole centavos as text; null when it is not a plain amount. */
export function pesosToCentavos(pesos: string): string | null {
	const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(pesos.trim())
	if (!match) return null
	const whole = match[1] ?? "0"
	const fraction = (match[2] ?? "").padEnd(2, "0")
	return String(BigInt(whole) * 100n + BigInt(fraction))
}

const text = (value: string | null | undefined) => (value ?? "").trim()

export function mapClient(row: LegacyClientRow): Mapped {
	const email = text(row.email).toLowerCase()
	const mobile = text(row.mobile).replace(/[^\d+]/g, "")
	if (email === "" && mobile === "") {
		return unmapped(row.id, "client has neither an email nor a mobile number")
	}
	return {
		ok: true,
		record: {
			legacy_id: row.id,
			name: text(row.name),
			email,
			email_verified:
				email !== "" && text(row.email_confirmed).toUpperCase() === "Y" ? "true" : "false",
			mobile,
			birth_date: text(row.birth_date),
			gender: lookup(LEGACY_VALUE_MAPS.sex, row.sex) ?? "",
			nationality: text(row.citizenship),
		},
	}
}

export function mapBookingItem(row: LegacyBookingItemRow): Mapped {
	const status = lookup(LEGACY_VALUE_MAPS.bookingStatus, row.booking_status)
	if (!status) return unmapped(row.item_id, `unknown booking status "${row.booking_status}"`)
	const itemStatus =
		row.item_status === null ? "" : lookup(LEGACY_VALUE_MAPS.itemStatus, row.item_status)
	if (itemStatus === null) return unmapped(row.item_id, `unknown item status "${row.item_status}"`)
	const fee = pesosToCentavos(row.amount_pesos)
	if (fee === null)
		return unmapped(row.item_id, `amount "${row.amount_pesos}" is not a peso amount`)
	return {
		ok: true,
		record: {
			legacy_id: row.item_id,
			booking_legacy_id: row.booking_id,
			reference_number: text(row.reference_number),
			client_legacy_id: row.client_id,
			status,
			booked_at: row.booked_at,
			service_code: text(row.service_code).toUpperCase(),
			location_code: text(row.office_code).toUpperCase(),
			starts_at: row.starts_at,
			ends_at: text(row.ends_at),
			fee_centavos: fee,
			item_status: itemStatus,
		},
	}
}

export function mapPayment(row: LegacyPaymentRow): Mapped {
	const status = lookup(LEGACY_VALUE_MAPS.paymentStatus, row.status)
	if (!status) return unmapped(row.id, `unknown payment status "${row.status}"`)
	const amount = pesosToCentavos(row.amount_pesos)
	if (amount === null) return unmapped(row.id, `amount "${row.amount_pesos}" is not a peso amount`)
	return {
		ok: true,
		record: {
			legacy_id: row.id,
			booking_legacy_id: row.booking_id,
			reference: text(row.reference),
			// Kept as the legacy system wrote it (MIG-3): the channel is history, not a QSPS channel.
			channel: text(row.channel).toLowerCase(),
			amount_centavos: amount,
			status,
			paid_at: row.paid_at,
		},
	}
}

/**
 * A legacy certificate as an issued document (MIG-4). `legacy_id` is the id
 * the old QR codes carry; with the made-up schema that is `cert_id`. Confirm
 * against BOQ's sample codes before cutover (runbook step "QR samples").
 */
export function mapCertificate(row: LegacyCertificateRow): Mapped {
	const documentType = lookup(LEGACY_VALUE_MAPS.documentType, row.cert_type)
	if (!documentType) {
		return unmapped(row.id, `certificate type "${row.cert_type}" has no QSPS document type`)
	}
	return {
		ok: true,
		record: {
			legacy_id: row.id,
			document_type: documentType,
			document_number: text(row.cert_no),
			// Midnight means the legacy system kept a date only.
			issued_at: row.issued_at.endsWith(" 00:00") ? row.issued_at.slice(0, 10) : row.issued_at,
			location_code: text(row.office_code).toUpperCase(),
			status: row.is_revoked ? "revoked" : "valid",
			valid_until: text(row.valid_until),
			holder_name: text(row.holder_name),
			holder_birth_date: text(row.holder_birth_date),
		},
	}
}

/** Staging columns per file, in order (docs/migration/README.md). */
export const STAGING_COLUMNS = {
	code_mappings: ["kind", "legacy_code", "qsps_code"],
	users: [
		"legacy_id",
		"name",
		"email",
		"email_verified",
		"mobile",
		"birth_date",
		"gender",
		"nationality",
	],
	bookings: [
		"legacy_id",
		"booking_legacy_id",
		"reference_number",
		"client_legacy_id",
		"status",
		"booked_at",
		"service_code",
		"location_code",
		"starts_at",
		"ends_at",
		"fee_centavos",
		"item_status",
	],
	payments: [
		"legacy_id",
		"booking_legacy_id",
		"reference",
		"channel",
		"amount_centavos",
		"status",
		"paid_at",
	],
	documents: [
		"legacy_id",
		"document_type",
		"document_number",
		"issued_at",
		"location_code",
		"status",
		"valid_until",
		"holder_name",
		"holder_birth_date",
	],
} as const

export type StagingEntity = keyof typeof STAGING_COLUMNS

/** The order a full import loads in (docs/migration/README.md, "Order of a full import"). */
export const LOAD_ORDER: readonly StagingEntity[] = [
	"users",
	"code_mappings",
	"bookings",
	"payments",
	"documents",
]
