import { Logger } from "@nestjs/common"

import { env } from "@/config/env.config"

import { DemoModeService } from "./demo-mode.service"

jest.mock("@/config/env.config", () => ({
	env: { NODE_ENV: "test", DEMO_MODE: false, DEMO_BANNER_TEXT: "DEMO - test banner" },
}))

const mutableEnv = env as unknown as { NODE_ENV: string; DEMO_MODE: boolean }

describe("DemoModeService (RON-290)", () => {
	afterEach(() => {
		mutableEnv.NODE_ENV = "test"
		mutableEnv.DEMO_MODE = false
		jest.restoreAllMocks()
	})

	it("reports demo mode off with no banner when the switch is off", () => {
		expect(new DemoModeService().status()).toEqual({ demoMode: false, demoBannerText: null })
	})

	it("reports demo mode on with the banner text when the switch is on", () => {
		mutableEnv.DEMO_MODE = true
		expect(new DemoModeService().status()).toEqual({
			demoMode: true,
			demoBannerText: "DEMO - test banner",
		})
	})

	it("warns at startup with DEMO_MODE on and NODE_ENV=production, and does not throw (AC4)", () => {
		mutableEnv.DEMO_MODE = true
		mutableEnv.NODE_ENV = "production"
		const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)

		expect(() => new DemoModeService().onApplicationBootstrap()).not.toThrow()
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining("DEMO_MODE is ON while NODE_ENV=production")
		)
	})

	it("does not warn when DEMO_MODE is off in production", () => {
		mutableEnv.NODE_ENV = "production"
		const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)

		new DemoModeService().onApplicationBootstrap()
		expect(warn).not.toHaveBeenCalled()
	})
})
