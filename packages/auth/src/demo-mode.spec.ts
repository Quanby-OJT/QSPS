import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { DEMO_MODE_RULE_CASES } from "@repo/contracts/demo-mode"

import { DEMO_TWO_FACTOR_OTP, demoTwoFactorOtp, isDemoMode } from "./demo-mode.js"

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
 * Integration item 7: demo mode changes where SMS goes and which Email / SMS
 * code is accepted, never who must sign in with MFA. Staff MFA (AUTH-2) stays
 * mandatory for the seeded admins in a demo. Inside the Better Auth
 * configuration the switch is read in exactly one place: `demoTwoFactorOtp`,
 * which fixes the emailed / SMS code at 123456 (and nothing else).
 */
describe("DEMO_MODE and staff MFA", () => {
	const config = readFileSync(new URL("./config.ts", import.meta.url), "utf8")

	it("is not read directly by the Better Auth configuration (no MFA or sign-in bypass)", () => {
		expect(config).not.toMatch(/isDemoMode|isDemoModeValue|DEMO_MODE/)
	})

	it("reaches the configuration only through demoTwoFactorOtp", () => {
		const demoImports = config.match(/import \{[^}]*\} from "\.\/demo-mode\.js"/g) ?? []
		expect(demoImports).toEqual(['import { demoTwoFactorOtp } from "./demo-mode.js"'])
		expect(config.match(/demoTwoFactorOtp\(\)/g)).toHaveLength(1)
		expect(config).toMatch(/fixedTwoFactorOtp: demoTwoFactorOtp\(\)/)
	})
})

describe("demoTwoFactorOtp", () => {
	it.each(DEMO_MODE_RULE_CASES.on)("is 123456 for DEMO_MODE=%j", value => {
		expect(demoTwoFactorOtp({ DEMO_MODE: value })).toBe(DEMO_TWO_FACTOR_OTP)
		expect(DEMO_TWO_FACTOR_OTP).toBe("123456")
	})

	it.each(DEMO_MODE_RULE_CASES.off)("is undefined (random codes) for DEMO_MODE=%j", value => {
		expect(demoTwoFactorOtp({ DEMO_MODE: value })).toBeUndefined()
	})
})
