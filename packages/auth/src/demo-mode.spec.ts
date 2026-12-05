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
