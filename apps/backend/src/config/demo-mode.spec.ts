import { DEFAULT_DEMO_BANNER_TEXT, demoModeStartupWarning, isDemoModeValue } from "./demo-mode"

describe("isDemoModeValue (RON-290: the one DEMO_MODE rule)", () => {
	it.each(["true", "TRUE", "True", "1"])("is on for %p", value => {
		expect(isDemoModeValue(value)).toBe(true)
	})

	it.each([undefined, null, "", "false", "0", "yes", "on", " true", "true ", "2"])(
		"is off for %p",
		value => {
			expect(isDemoModeValue(value)).toBe(false)
		}
	)
})

describe("demoModeStartupWarning (RON-290 AC4)", () => {
	it("warns loudly when DEMO_MODE is on in production, and names the go-live checklist", () => {
		const warning = demoModeStartupWarning("production", true)
		expect(warning).toContain("DEMO_MODE is ON while NODE_ENV=production")
		expect(warning).toContain("docs/demo/DEMO-MODE.md")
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
