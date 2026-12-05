import type { drizzle } from "drizzle-orm/node-postgres"

import type { schema } from "../schema.js"
import type { DemoSeedPlan } from "./demo-env.js"
import type { ManilaDay } from "./time.js"

type SeedDb = ReturnType<typeof drizzle<typeof schema>>

/** The transaction every demo seed module writes through. */
export type SeedTx = Parameters<Parameters<SeedDb["transaction"]>[0]>[0]

/** One dataset (reference, users, transactions, migration samples). Must be idempotent. */
export interface SeedModule {
	name: string
	run(context: SeedContext): Promise<void>
}

/** Shared state handed from module to module, in the order they run. */
export interface SeedContext {
	tx: SeedTx
	plan: DemoSeedPlan
	/** When this run started; "today" is its Manila day. */
	now: Date
	today: ManilaDay
	/** Row counts written or confirmed by each module, printed at the end. */
	summary: Record<string, number | string>
}
