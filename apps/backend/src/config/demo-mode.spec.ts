import { isDemoMode as authIsDemoMode } from "@repo/auth/sms"
import { DEMO_MODE_RULE_CASES } from "@repo/contracts/demo-mode"

import { DEFAULT_DEMO_BANNER_TEXT, demoModeStartupWarning, isDemoModeValue } from "./demo-mode"
import { env } from "./env.config"

/**
 * Integration (section 9 item 1): every DEMO_MODE reader runs the same shared
 * table from `@repo/contracts`. Surrounding spaces are ignored, so " true" is on.
 */
describe("isDemoModeValue (RON-290: the one DEMO_MODE rule)", () => {
	it.each(DEMO_MODE_RULE_CASES.on)("is on for %j", value => {
		expect(isDemoModeValue(value)).toBe(true)
	})

	it.each([...DEMO_MODE_RULE_CASES.off, null])("is off for %j", value => {
		expect(isDemoModeValue(value)).toBe(false)
	})

	it("agrees with the auth package's reader on every shared case", () => {
		for (const value of [...DEMO_MODE_RULE_CASES.on, ...DEMO_MODE_RULE_CASES.off]) {
			expect(isDemoModeValue(value)).toBe(authIsDemoMode({ DEMO_MODE: value }))
		}
	})

	it("is what env.DEMO_MODE was parsed with", () => {
		expect(env.DEMO_MODE).toBe(isDemoModeValue(process.env.DEMO_MODE))
	})
})

describe("demoModeStartupWarning (RON-290 AC4)", () => {
	it("warns loudly when DEMO_MODE is on in production, and names the go-live checklist", () => {
		const warning = demoModeStartupWarning("production", true)
		expect(warning).toContain("DEMO_MODE is ON while NODE_ENV=production")
		expect(warning).toContain("docs/demo/DEMO-MODE.md")
		expect(warning).toContain("sign-in code is always 123456")
	})

	it("says nothing when DEMO_MODE is off, in production or not", () => {
		expect(demoModeStartupWarning("production", false)).toBeNull()
		expect(demoModeStartupWarning("development", false)).toBeNull()
	})

	it("says nothing outside production", () => {
		expect(demoModeStartupWarning("development", true)).toBeNull()
		expect(demoModeStartupWarning("test", true)).toBeNull()
	})

	it("has a default banner text that says no real money moves", () => {
		expect(DEFAULT_DEMO_BANNER_TEXT).toMatch(/no real money/i)
	})
})
