import { describe, expect, it } from "vitest"

import { isDemoMode } from "./demo-mode.js"

describe("isDemoMode", () => {
	it.each(["true", "TRUE", "True", "1", " true "])("is on for %j", value => {
		expect(isDemoMode({ DEMO_MODE: value })).toBe(true)
	})

	it.each([undefined, "", "false", "0", "yes", "on", "2", "truthy"])("is off for %j", value => {
		expect(isDemoMode({ DEMO_MODE: value })).toBe(false)
	})
})
