import { env } from "@/config/env.config"

import type { PaymentProvider } from "./payment-provider"
import { buildPaymentProviders, PaymentProviderRegistry } from "./provider-registry"

jest.mock("@/config/env.config", () => ({
	env: {
		NODE_ENV: "test",
		FAKE_PAYMENT_SECRET: "test-secret",
		PAYMENT_FAKE_ENABLED: true,
		DEMO_MODE: false,
		DEMO_GATEWAY_SECRET: "demo-test-secret",
		APP_WEB_URL: "http://localhost:3001",
	},
}))

const mutableEnv = env as unknown as {
	NODE_ENV: string
	PAYMENT_FAKE_ENABLED: boolean
	DEMO_MODE: boolean
}

function stubProvider(code: string, isSimulated?: boolean): PaymentProvider {
	return {
		code,
		isSimulated,
		createCheckout: jest.fn(),
		parseNotification: jest.fn(),
		queryStatus: jest.fn(),
	}
}

const quietLogger = () => ({ warn: jest.fn() })

describe("PaymentProviderRegistry", () => {
	it("finds a provider by its code", () => {
		const fake = stubProvider("fake")
		const registry = new PaymentProviderRegistry([fake, stubProvider("other")])

		expect(registry.find("fake")).toBe(fake)
		expect(registry.find("missing")).toBeUndefined()
		expect(registry.codes()).toEqual(["fake", "other"])
	})

	it("refuses two providers with the same code", () => {
		expect(() => new PaymentProviderRegistry([stubProvider("a"), stubProvider("a")])).toThrow(
			'Two payment providers use the code "a"'
		)
	})

	it("reports simulators from the provider, or by code when it is not registered (RON-290)", () => {
		const registry = new PaymentProviderRegistry([stubProvider("real"), stubProvider("sim", true)])

		expect(registry.isSimulated("real")).toBe(false)
		expect(registry.isSimulated("sim")).toBe(true)
		expect(registry.isSimulated("fake")).toBe(true)
		expect(registry.isSimulated("demo-gcash")).toBe(true)
		expect(registry.isSimulated("linkbiz")).toBe(false)
		expect(registry.isSimulated(null)).toBe(false)
	})
})

describe("buildPaymentProviders", () => {
	afterEach(() => {
		mutableEnv.NODE_ENV = "test"
		mutableEnv.PAYMENT_FAKE_ENABLED = true
		mutableEnv.DEMO_MODE = false
	})

	it("includes the fake gateway when the deprecated flag is on, and says it is deprecated", () => {
		const logger = quietLogger()
		expect(buildPaymentProviders(logger).map(p => p.code)).toEqual(["onsite", "fake"])
		// The alias never registers the demo brands (RON-285).
		expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("deprecated"))
	})

	it("leaves the fake gateway out when the flag is off", () => {
		mutableEnv.PAYMENT_FAKE_ENABLED = false
		expect(buildPaymentProviders(quietLogger()).map(p => p.code)).not.toContain("fake")
	})

	it("honours the deprecated flag in production too: the switch is explicit (RON-290)", () => {
		mutableEnv.NODE_ENV = "production"
		expect(buildPaymentProviders(quietLogger()).map(p => p.code)).toContain("fake")
	})

	it("registers no simulator at all when DEMO_MODE and the flag are off (RON-290 AC1)", () => {
		mutableEnv.PAYMENT_FAKE_ENABLED = false
		mutableEnv.DEMO_MODE = false
		const providers = buildPaymentProviders(quietLogger())

		expect(providers.map(p => p.code)).toEqual(["onsite"])
		expect(providers.some(p => p.isSimulated)).toBe(false)
	})

	it("registers the simulators when DEMO_MODE is on, without a deprecation warning (RON-290 AC2)", () => {
		mutableEnv.PAYMENT_FAKE_ENABLED = false
		mutableEnv.DEMO_MODE = true
		const logger = quietLogger()
		const providers = buildPaymentProviders(logger)

		expect(providers.map(p => p.code)).toEqual([
			"onsite",
			"fake",
			"demo-gcash",
			"demo-maya",
			"demo-card",
			"demo-linkbiz",
		])
		expect(providers.filter(p => p.code !== "onsite").every(p => p.isSimulated)).toBe(true)
		expect(logger.warn).not.toHaveBeenCalled()
	})

	it("always includes the onsite cashier provider, in production too (PAY-4)", () => {
		mutableEnv.NODE_ENV = "production"
		mutableEnv.PAYMENT_FAKE_ENABLED = false
		expect(buildPaymentProviders(quietLogger()).map(p => p.code)).toEqual(["onsite"])
	})
})
