import { sql } from "drizzle-orm"

import type { SeedModule } from "./context.js"
import { addDays, isoDate } from "./time.js"

/**
 * Integration (section 9 item 4): after the history is written, name the
 * most recent finished Manila day that has demo payments a settlement file
 * can be generated for, so the demo can go straight to Settlement
 * reconciliation -> "Generate a demo settlement file" (WT-A, RON-287) for that
 * provider and day. No new schema and nothing written: the generator reads
 * the seeded payments themselves (succeeded or refunded, on a `demo-*`
 * gateway, flagged `is_simulated`, counted by receipt day as the API does).
 */

/** How far back the demo looks for a settlement day. */
export const SETTLEMENT_LOOKBACK_DAYS = 7

/** The summary line the seed prints ("  settlement: demo day ready to import: 2026-12-05: demo-gcash 3"). */
export const SETTLEMENT_SUMMARY_KEY = "settlement: demo day ready to import"

export interface SettlementDayRow {
	/** Manila day, YYYY-MM-DD. */
	day: string
	providerCode: string
	payments: number
}

/** The latest day in `rows` (all providers of that day), or null when there is none. */
export function latestSettlementDay(
	rows: readonly SettlementDayRow[]
): { day: string; providers: SettlementDayRow[] } | null {
	const days = [...new Set(rows.map(row => row.day))].sort()
	const day = days.at(-1)
	if (!day) return null
	return {
		day,
		providers: rows
			.filter(row => row.day === day)
			.sort((a, b) => a.providerCode.localeCompare(b.providerCode)),
	}
}

export function describeSettlementDay(found: ReturnType<typeof latestSettlementDay>): string {
	if (!found) return `none in the last ${SETTLEMENT_LOOKBACK_DAYS} days`
	return `${found.day}: ${found.providers.map(row => `${row.providerCode} ${row.payments}`).join(", ")}`
}

export const settlementModule: SeedModule = {
	name: "settlement",
	async run(context) {
		const { tx, today, summary } = context
		const from = isoDate(addDays(today, -SETTLEMENT_LOOKBACK_DAYS))
		const until = isoDate(today)
		// Stored timestamps are UTC without a zone; Manila is UTC+08:00.
		const result = await tx.execute<{ day: string; provider_code: string; payments: string }>(sql`
			select to_char(coalesce(r.issued_at, p.created_at) + interval '8 hours', 'YYYY-MM-DD') as day,
				p.provider_code,
				count(*)::text as payments
			from payments p
			left join receipts r on r.payment_id = p.id
			where p.provider_code like 'demo-%'
				and p.is_simulated
				and p.status in ('succeeded', 'refunded')
				and p.provider_reference is not null
			group by 1, 2
			having to_char(coalesce(r.issued_at, p.created_at) + interval '8 hours', 'YYYY-MM-DD') >= ${from}
				and to_char(coalesce(r.issued_at, p.created_at) + interval '8 hours', 'YYYY-MM-DD') < ${until}
		`)
		const found = latestSettlementDay(
			result.rows.map(row => ({
				day: row.day,
				providerCode: row.provider_code,
				payments: Number(row.payments),
			}))
		)
		summary[SETTLEMENT_SUMMARY_KEY] = describeSettlementDay(found)
	},
}
