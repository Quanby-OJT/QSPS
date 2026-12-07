import "dotenv/config"

import { execSync } from "node:child_process"
import path from "node:path"
import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"

import { PolicyDocumentSummarySchema } from "@repo/contracts"
import { isDemoModeValue } from "@repo/contracts/demo-mode"

import { DEMO_COUNTED_TABLES } from "./counts.js"
import { EXPEDITE_DEMO_CLIENT_IDS, EXPEDITE_SUMMARY_KEY } from "./expedite-demo.js"
import { BOOKABLE_SERVICE_CODES, DEMO_POLICY_KEYS } from "./reference.js"
import { SETTLEMENT_SUMMARY_KEY } from "./settlement.js"

/**
 * RON-280 AC1 + AC5: runs the real `seed:demo` twice against a throwaway
 * database and checks the second run changes no row count.
 *
 * Opt-in: needs SEED_DB_TEST=1, DATABASE_URL pointing at a disposable local
 * database, and SEED_DEFAULT_PASSWORD. CI runs it in the backend-e2e job
 * (`pnpm -F @repo/db test:seed-db`); a plain `pnpm test` skips it.
 */

const enabled = process.env.SEED_DB_TEST === "1"
const packageRoot = path.resolve(import.meta.dirname, "..", "..")

let lastOutput = ""

function runSeedDemo(): Record<string, number> {
	const output = execSync("pnpm run seed:demo", {
		cwd: packageRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		env: { ...process.env, NODE_ENV: "test" },
	})
	lastOutput = output
	const counts: Record<string, number> = {}
	const lines = output.split(/\r?\n/)
	const start = lines.findIndex(line => line.trim() === "Row counts:")
	for (const line of lines.slice(start + 1)) {
		const match = /^\s+([a-z_]+)\s+(\d+)$/.exec(line)
		if (match?.[1] && match[2]) counts[match[1]] = Number(match[2])
	}
	return counts
}

describe.skipIf(!enabled)("db:seed:demo against a throwaway database", () => {
	const pool = new Pool({ connectionString: process.env.DATABASE_URL })
	afterAll(async () => {
		await pool.end()
	})

	it("gives the same row counts when run twice (no duplicates)", () => {
		const first = runSeedDemo()
		const second = runSeedDemo()

		expect(Object.keys(first).sort()).toEqual([...DEMO_COUNTED_TABLES].sort())
		expect(second).toEqual(first)
		expect(first.users).toBeGreaterThan(0)
	}, 600_000)

	// Integration item 4: with DEMO_MODE on there is a recent day to generate a settlement file for.
	it.skipIf(!isDemoModeValue(process.env.DEMO_MODE))(
		"names a recent day of demo payments ready to import (DEMO_MODE on)",
		() => {
			if (!lastOutput) runSeedDemo()
			const line = lastOutput.split(/\r?\n/).find(row => row.includes(SETTLEMENT_SUMMARY_KEY))
			expect(line).toMatch(/\d{4}-\d{2}-\d{2}: demo-/)
		},
		600_000
	)

	// Integration item 2: every seeded gateway payment is flagged simulated, cashier ones are not.
	it("flags every fake/demo-* payment as simulated and no onsite one", async () => {
		if (!lastOutput) runSeedDemo()
		const unflagged = await pool.query<{ count: string }>(
			`select count(*)::text as count from payments
			 where (provider_code = 'fake' or provider_code like 'demo-%') and not is_simulated`
		)
		expect(Number(unflagged.rows[0]?.count)).toBe(0)
		const onsiteFlagged = await pool.query<{ count: string }>(
			`select count(*)::text as count from payments where provider_code = 'onsite' and is_simulated`
		)
		expect(Number(onsiteFlagged.rows[0]?.count)).toBe(0)
	}, 600_000)

	// Integration item 6: the Demo SMS inbox is not empty at demo start (DEMO_MODE on).
	it.skipIf(!isDemoModeValue(process.env.DEMO_MODE))(
		"leaves sample messages in the demo SMS inbox for the verified-mobile client",
		async () => {
			if (!lastOutput) runSeedDemo()
			const inbox = await pool.query<{ count: string }>(
				`select count(*)::text as count from demo_sms_messages where recipient = '+639170000104'`
			)
			expect(Number(inbox.rows[0]?.count)).toBeGreaterThanOrEqual(2)
		},
		600_000
	)

	// AUTH-2: staff start without two-factor, so their first sign-in goes to
	// enrolment (/security/setup-mfa) and later sign-ins ask for a code.
	it("leaves every staff account to set up two-factor on first sign-in", async () => {
		if (!lastOutput) runSeedDemo()
		const withMfa = await pool.query<{ id: string }>(
			`select id from users u where account_type = 'staff' and two_factor_enabled
			 and not exists (select 1 from two_factors t where t.user_id = u.id)`
		)
		expect(withMfa.rows).toEqual([])
	}, 600_000)

	// Integration item 5 (RON-254 R209): the dashboard's "fewer than two approvers"
	// warning must not show, and a pending fee change by one Super Admin can be
	// approved by the other. Same approver rule as ChangeApprovalService.approverIds.
	it("leaves two active approvers and a pending fee change the other one can approve", async () => {
		if (!lastOutput) runSeedDemo()
		const approvers = await pool.query<{ id: string }>(
			`select distinct u.id from users u
			 join user_roles ur on ur.user_id = u.id
			 join roles r on r.id = ur.role_id
			 left join role_permissions rp on rp.role_id = r.id
			 left join permissions p on p.id = rp.permission_id
			 where u.disabled_at is null and u.deleted_at is null
			   and (r.name = 'Super Admin' or p.name = 'settings.changes:approve' or p.name = 'settings:*')`
		)
		const approverIds = approvers.rows.map(row => row.id)
		expect(approverIds).toEqual(expect.arrayContaining(["seed-user-admin", "demo-staff-admin2"]))
		expect(approverIds.length).toBeGreaterThanOrEqual(2)

		const pending = await pool.query<{ requested_by: string }>(
			`select requested_by from change_requests where type = 'service_fee' and status = 'pending'`
		)
		expect(pending.rows.length).toBeGreaterThan(0)
		for (const row of pending.rows) {
			expect(approverIds.filter(id => id !== row.requested_by).length).toBeGreaterThan(0)
		}
	}, 600_000)

	// RON-297 AC8: a fully booked Water Testing date at Cebu, a closed day, and
	// expedite requests in every state that follow the expedite date rule.
	it("leaves a fully booked Water Testing date at Cebu, a closed day, and requests in every state", async () => {
		if (!lastOutput) runSeedDemo()
		const line = lastOutput.split(/\r?\n/).find(row => row.includes(EXPEDITE_SUMMARY_KEY))
		const fullDate = /(\d{4}-\d{2}-\d{2})/.exec(line ?? "")?.[1]
		expect(fullDate).toBeDefined()

		// Every slot of every bookable service at the four stations is full that day.
		const day = await pool.query<{ code: string; location: string; slots: string; open: string }>(
			`select s.code, l.code as location, count(*)::text as slots,
			        count(*) filter (where not ss.is_disabled and ss.booked_count < ss.capacity)::text as open
			 from schedule_slots ss
			 join services s on s.id = ss.service_id
			 join locations l on l.id = ss.location_id
			 where l.code in ('MNL', 'CEB', 'DVO', 'CRK') and s.code = any($2)
			   and (ss.starts_at at time zone 'UTC' at time zone 'Asia/Manila')::date = $1::date
			 group by s.code, l.code`,
			[fullDate, BOOKABLE_SERVICE_CODES]
		)
		expect(day.rows.length).toBe(24)
		for (const row of day.rows) {
			expect(Number(row.slots)).toBeGreaterThan(0)
			expect(row.open).toBe("0")
		}
		expect(
			day.rows.find(row => row.code === "WATER-TESTING" && row.location === "CEB")
		).toBeDefined()

		// A closed day: every slot blocked.
		const closed = await pool.query<{ open: string }>(
			`select count(*) filter (where not is_disabled)::text as open
			 from schedule_slots where disabled_reason = 'Station closed for a holiday (demo)'`
		)
		expect(closed.rows[0]?.open).toBe("0")

		const states = await pool.query<{ client_id: string; status: string; decided: boolean }>(
			`select b.client_id, b.status, er.decided_at is not null as decided
			 from expedite_requests er join bookings b on b.id = er.booking_id
			 where b.client_id = any($1)`,
			[Object.values(EXPEDITE_DEMO_CLIENT_IDS)]
		)
		const byClient = new Map(states.rows.map(row => [row.client_id, row]))
		expect(byClient.get(EXPEDITE_DEMO_CLIENT_IDS.pending)).toMatchObject({
			status: "pending_approval",
			decided: false,
		})
		expect(byClient.get(EXPEDITE_DEMO_CLIENT_IDS.approved)).toMatchObject({
			status: "pending_payment",
			decided: true,
		})
		expect(byClient.get(EXPEDITE_DEMO_CLIENT_IDS.rejected)).toMatchObject({
			status: "rejected",
			decided: true,
		})
	}, 600_000)

	/** Every stored policy version, shaped as GET /bookings/policies returns it. */
	async function policySummaries() {
		const rows = await pool.query<{
			id: number
			document_key: string
			version: number
			title: string
			body: string
			requires_acceptance: boolean
			effective_from: string
			applies_to_all_services: boolean
		}>(
			`select id, document_key, version, title, body, requires_acceptance,
			        effective_from::text as effective_from, applies_to_all_services
			 from policy_documents order by id`
		)
		return rows.rows.map(row => ({
			id: row.id,
			documentKey: row.document_key,
			version: row.version,
			title: row.title,
			body: row.body,
			requiresAcceptance: row.requires_acceptance,
			effectiveFrom: row.effective_from,
			appliesToAllServices: row.applies_to_all_services,
			serviceNames: [] as string[],
		}))
	}

	// RON-250 follow-up: the demo policies used non-UUID document keys, so
	// GET /bookings/policies failed output validation (500) on demo data.
	it("stores booking policies that parse against the contract", async () => {
		if (!lastOutput) runSeedDemo()
		const summaries = await policySummaries()
		expect(summaries.length).toBeGreaterThan(0)
		for (const summary of summaries) {
			expect(PolicyDocumentSummarySchema.safeParse(summary).success).toBe(true)
		}
		expect(new Set(summaries.map(row => row.documentKey))).toEqual(
			new Set(Object.values(DEMO_POLICY_KEYS))
		)
	}, 600_000)

	// A database seeded by the old demo seed holds the bad keys; a reseed repairs
	// them in place (same ids, so policy acceptances still point at them).
	it("repairs policy rows an older demo seed wrote under non-UUID keys", async () => {
		if (!lastOutput) runSeedDemo()
		const before = await pool.query<{ id: number; version: number }>(
			`select id, version from policy_documents where document_key = $1 order by version`,
			[DEMO_POLICY_KEYS.refund]
		)
		await pool.query(
			`update policy_documents set document_key = 'demo-refund-policy' where document_key = $1`,
			[DEMO_POLICY_KEYS.refund]
		)
		await pool.query(
			`update policy_documents set document_key = 'demo-no-show-policy' where document_key = $1`,
			[DEMO_POLICY_KEYS.noShow]
		)

		runSeedDemo()

		const after = await pool.query<{ id: number; version: number }>(
			`select id, version from policy_documents where document_key = $1 order by version`,
			[DEMO_POLICY_KEYS.refund]
		)
		expect(after.rows).toEqual(before.rows)
		for (const summary of await policySummaries()) {
			expect(PolicyDocumentSummarySchema.safeParse(summary).success).toBe(true)
		}
	}, 600_000)
})
