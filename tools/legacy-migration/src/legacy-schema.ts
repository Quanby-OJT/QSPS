/**
 * MIG-5: every legacy table and column name lives in this file.
 *
 * The real legacy schema has not been handed over (PRD decision B3), so these
 * queries read the MADE-UP schema in fixtures/legacy-sample.sql. When the dump
 * arrives, rewrite the queries here (and config/code-map.json) so each one
 * returns the same aliased columns; transform.ts and everything after it stay
 * the same.
 *
 * Rules for every query:
 * - read only; select only what a staging file needs, never a password column;
 * - return text: dates as YYYY-MM-DD, local times as YYYY-MM-DD HH24:MI (the
 *   legacy system stores Asia/Manila wall-clock time), money as pesos with two
 *   decimals, so nothing is shifted by the driver's time zone or by floats;
 * - order by the legacy id, so the same dump always gives the same files.
 */

export const LEGACY_SCHEMA = "legacy"

export interface LegacyOfficeRow {
	code: string
	name: string
}

export interface LegacyServiceRow {
	code: string
	name: string
}

export interface LegacyClientRow {
	id: string
	name: string
	email: string | null
	email_confirmed: string | null
	mobile: string | null
	birth_date: string | null
	sex: string | null
	citizenship: string | null
}

export interface LegacyBookingItemRow {
	item_id: string
	booking_id: string
	reference_number: string
	client_id: string
	booking_status: string
	booked_at: string
	service_code: string
	office_code: string
	starts_at: string
	ends_at: string | null
	amount_pesos: string
	item_status: string | null
}

export interface LegacyPaymentRow {
	id: string
	booking_id: string
	reference: string
	channel: string
	amount_pesos: string
	status: string
	paid_at: string
}

export interface LegacyCertificateRow {
	id: string
	cert_type: string
	cert_no: string
	issued_at: string
	office_code: string
	holder_name: string
	holder_birth_date: string | null
	valid_until: string | null
	is_revoked: boolean
}

const local = (column: string) => `to_char(${column}, 'YYYY-MM-DD HH24:MI')`
const day = (column: string) => `to_char(${column}, 'YYYY-MM-DD')`
const pesos = (column: string) => `to_char(${column}, 'FM999999999990.00')`

export const LEGACY_QUERIES = {
	offices: `
		select office_code as code, office_name as name
		from ${LEGACY_SCHEMA}.offices
		order by office_id`,

	services: `
		select svc_code as code, svc_name as name
		from ${LEGACY_SCHEMA}.services
		order by svc_id`,

	// pwd_hash is deliberately not selected: no legacy password ever leaves the dump.
	clients: `
		select client_id::text as id, full_name as name, email, email_confirmed,
			mobile_no as mobile, ${day("dob")} as birth_date, sex, citizenship
		from ${LEGACY_SCHEMA}.clients
		order by client_id`,

	bookingItems: `
		select i.item_id::text as item_id, a.appt_id::text as booking_id,
			a.ref_no as reference_number, a.client_id::text as client_id,
			a.appt_status as booking_status, ${local("a.created_on")} as booked_at,
			s.svc_code as service_code, o.office_code as office_code,
			${local("i.sched_start")} as starts_at, ${local("i.sched_end")} as ends_at,
			${pesos("i.amount")} as amount_pesos, i.item_status
		from ${LEGACY_SCHEMA}.appointment_items i
		join ${LEGACY_SCHEMA}.appointments a on a.appt_id = i.appt_id
		join ${LEGACY_SCHEMA}.services s on s.svc_id = i.svc_id
		join ${LEGACY_SCHEMA}.offices o on o.office_id = a.office_id
		order by i.item_id`,

	payments: `
		select pay_id::text as id, appt_id::text as booking_id, or_no as reference,
			pay_mode as channel, ${pesos("amount")} as amount_pesos, pay_status as status,
			${local("paid_on")} as paid_at
		from ${LEGACY_SCHEMA}.payments
		order by pay_id`,

	// The holder's birth date comes from the client record when there is one.
	certificates: `
		select c.cert_id::text as id, c.cert_type, c.cert_no, ${local("c.issued_on")} as issued_at,
			o.office_code, c.holder_name, ${day("cl.dob")} as holder_birth_date,
			${day("c.valid_until")} as valid_until, c.is_revoked
		from ${LEGACY_SCHEMA}.certificates c
		join ${LEGACY_SCHEMA}.offices o on o.office_id = c.office_id
		left join ${LEGACY_SCHEMA}.clients cl on cl.client_id = c.client_id
		order by c.cert_id`,
} as const

/**
 * Legacy status and type values and what they mean in QSPS. A value missing
 * here is never guessed: the record goes to the unmapped report instead.
 */
export const LEGACY_VALUE_MAPS = {
	bookingStatus: {
		DONE: "completed",
		CANCELLED: "cancelled",
		REFUNDED: "refunded",
		FORFEIT: "forfeited",
		DENIED: "rejected",
		PAID: "paid",
	},
	itemStatus: {
		RELEASED: "issued",
		PENDING: "booked",
		DENIED: "rejected",
		NOSHOW: "no_show",
	},
	paymentStatus: {
		PAID: "succeeded",
		REFUNDED: "refunded",
		FAILED: "failed",
		EXPIRED: "expired",
	},
	/** Legacy certificate type to QSPS document type (DOMAIN-MODEL.md section 4). */
	documentType: {
		ICV: "icv-record",
		SP: "sanitary-permit",
		SSC: "ship-sanitation",
	},
	sex: {
		M: "Male",
		F: "Female",
	},
} as const satisfies Record<string, Record<string, string>>
