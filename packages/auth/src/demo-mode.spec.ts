import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { DEMO_MODE_RULE_CASES } from "@repo/contracts/demo-mode"

import { isDemoMode } from "./demo-mode.js"

/** Section 9 item 1: the same shared table every DEMO_MODE reader runs. */
describe("isDemoMode", () => {
	it.each(DEMO_MODE_RULE_CASES.on)("is on for %j", value => {
		expect(isDemoMode({ DEMO_MODE: value })).toBe(true)
	})

	it.each(DEMO_MODE_RULE_CASES.off)("is off for %j", value => {
		expect(isDemoMode({ DEMO_MODE: value })).toBe(false)
	})
})

/**
 * Integration item 7: demo mode changes where SMS goes, never who must sign in
 * with MFA. Staff MFA (AUTH-2) stays mandatory for the seeded admins in a demo.
 * Only the SMS adapter (sms.ts) may read the switch inside the auth package.
 */
describe("DEMO_MODE and staff MFA", () => {
	it("is not read by the Better Auth configuration (no MFA or sign-in bypass)", () => {
		const config = readFileSync(new URL("./config.ts", import.meta.url), "utf8")
		expect(config).not.toMatch(/isDemoMode|isDemoModeValue|DEMO_MODE|demo-mode/)
	})
})
