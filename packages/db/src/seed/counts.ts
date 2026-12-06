import { sql } from "drizzle-orm"

import type { SeedTx } from "./context.js"

/**
 * Tables the demo seed writes. Their row counts are printed after every run:
 * two runs in a row must print the same numbers (RON-280 AC1), and the DB
 * spec compares them.
 */
export const DEMO_COUNTED_TABLES = [
	"users",
	"accounts",
	"user_roles",
	"user_scopes",
	"services",
	"schedule_slots",
	"policies",
	"policy_documents",
	"policy_acceptances",
	"announcements",
	"payment_channels",
	"kiosk_devices",
	"form_templates",
	"bookings",
	"booking_items",
	"expedite_requests",
	"assessments",
	"documents",
	"document_sequences",
	"payments",
	"payment_events",
	"receipts",
	"refund_requests",
	"cashier_sessions",
	"collection_reports",
	"deposits",
	"change_requests",
	"notifications",
	"audit_log",
	"import_batches",
	"import_rows",
	"demo_sms_messages",
] as const

export async function countDemoTables(tx: SeedTx): Promise<Record<string, number>> {
	const counts: Record<string, number> = {}
	for (const table of DEMO_COUNTED_TABLES) {
		// The names come from the fixed list above, never from input.
		const result = await tx.execute<{ count: string }>(
			sql.raw(`select count(*)::text as count from "${table}"`)
		)
		counts[table] = Number(result.rows[0]?.count ?? 0)
	}
	return counts
}
