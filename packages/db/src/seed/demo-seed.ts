/* eslint-disable no-console -- CLI entrypoint: stdout/stderr is this script's only UI. */
import "dotenv/config"

import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { schema } from "../schema.js"
import { describeDatabase, exitWithSeedError } from "./cli.js"
import type { SeedContext, SeedModule } from "./context.js"
import { countDemoTables } from "./counts.js"
import { prepareDemoSeed } from "./demo-env.js"
import { demoSmsModule } from "./demo-sms.js"
import { expediteDemoModule } from "./expedite-demo.js"
import { peFormsModule } from "./pe-forms.js"
import { referenceModule } from "./reference.js"
import { settlementModule } from "./settlement.js"
import { manilaDayOf } from "./time.js"
import { transactionMonitorModule } from "./transaction-monitor.js"
import { transactionsModule } from "./transactions.js"
import { usersModule } from "./users.js"

/**
 * RON-280: `pnpm db:seed:demo`. Runs after `migrate` and the base `seed.ts`
 * (RBAC, admin) and adds the demo datasets, in order, in ONE transaction:
 * a failure leaves the database as it was. Every module is idempotent, so a
 * second run on the same day writes nothing new and prints the same counts.
 *
 * Refuses NODE_ENV=production unless DEMO_MODE=true (then warns and runs),
 * and any non-local database without ALLOW_REMOTE_SEED=true, before
 * connecting. Passwords come from SEED_DEFAULT_PASSWORD (never printed), else
 * the documented default "password123" (named in the output).
 */

/** Modules in run order. */
const DEMO_SEED_MODULES: SeedModule[] = [
	referenceModule,
	usersModule,
	transactionsModule,
	// RON-297: after the history, so it sees the slots' bookings.
	expediteDemoModule,
	// Demo flow 3.6b: questionnaire answers on the PE items the history booked.
	peFormsModule,
	// RON-294: known transactions and the monitor's missing coverage.
	transactionMonitorModule,
	settlementModule,
	demoSmsModule,
]

async function seedDemo(): Promise<void> {
	const plan = prepareDemoSeed(process.env, process.argv.slice(2))
	for (const warning of plan.warnings) console.warn(warning)

	const pool = new Pool({ connectionString: plan.databaseUrl })
	const db = drizzle({ client: pool, schema })
	const now = new Date()

	try {
		const counts = await db.transaction(async tx => {
			const context: SeedContext = { tx, plan, now, today: manilaDayOf(now), summary: {} }
			for (const module of DEMO_SEED_MODULES) {
				await module.run(context)
			}
			for (const [key, value] of Object.entries(context.summary)) {
				console.log(`  ${key}: ${value}`)
			}
			return countDemoTables(tx)
		})

		console.log(
			`Demo seed complete on ${describeDatabase(plan.databaseUrl)} ` +
				`(DEMO_MODE ${plan.demoMode ? "on" : "off"}, fake gateway ${plan.fakeGateway ? "on" : "off"}).`
		)
		console.log("Row counts:")
		for (const [table, count] of Object.entries(counts)) {
			console.log(`  ${table.padEnd(20)} ${count}`)
		}
		if (plan.notices.length > 0) {
			for (const notice of plan.notices) console.log(notice)
		} else {
			console.log("Passwords: from SEED_DEFAULT_PASSWORD (not printed).")
		}
		if (!plan.forcePassword) {
			console.log(
				"On a re-run, accounts that already had a password keep it: use --force-password or pnpm db:reset:demo to apply this one."
			)
		}
	} finally {
		await pool.end()
	}
}

void seedDemo().catch(error => exitWithSeedError(error, "Demo seeding"))
