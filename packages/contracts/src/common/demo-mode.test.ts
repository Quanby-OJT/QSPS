import { describe, expect, it } from "vitest"

import { DEMO_MODE_RULE_CASES, isDemoModeValue, isSimulatedProviderCode } from "./demo-mode"

describe("isDemoModeValue (the one DEMO_MODE rule)", () => {
	it.each(DEMO_MODE_RULE_CASES.on)("is on for %j", value => {
		expect(isDemoModeValue(value)).toBe(true)
	})

	it.each(DEMO_MODE_RULE_CASES.off)("is off for %j", value => {
		expect(isDemoModeValue(value)).toBe(false)
	})

	it("is off for null", () => {
		expect(isDemoModeValue(null)).toBe(false)
	})
})

describe("isSimulatedProviderCode", () => {
	it.each(["fake", "demo-gcash", "demo-maya", "demo-card", "demo-linkbiz"])(
		"flags %s as simulated",
		code => {
			expect(isSimulatedProviderCode(code)).toBe(true)
		}
	)

	it.each(["onsite", "manual", "legacy", "gcash", "linkbiz", "fake-ish"])(
		"does not flag %s",
		code => {
			expect(isSimulatedProviderCode(code)).toBe(false)
		}
	)
})
