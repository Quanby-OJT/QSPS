import { Inject, Injectable, Logger } from "@nestjs/common"

import { env } from "@/config/env.config"

import { DEMO_BRAND_KEYS, DemoGatewayProvider } from "./demo"
import { FakePaymentProvider } from "./fake"
import { OnsitePaymentProvider } from "./onsite"
import {
	isSimulatedProviderCode,
	ONSITE_PROVIDER_CODE,
	PAYMENT_PROVIDERS,
	type PaymentProvider,
} from "./payment-provider"

/**
 * The gateways this deployment can use, built once at startup.
 *
 * This is the only file outside a gateway's own folder that may import it
 * (enforced by the ESLint boundary rule in apps/backend/eslint.config.mjs).
 * To add a gateway: create `providers/<code>/`, export its class from
 * `providers/<code>/index.ts`, and add one line below.
 */
export function buildPaymentProviders(
	logger: Pick<Logger, "warn"> = new Logger("PaymentProviders")
): PaymentProvider[] {
	// PAY-4: cashier payments. Always present: it takes no notifications and
	// is never offered to clients at checkout (PaymentChannelService).
	const providers: PaymentProvider[] = [new OnsitePaymentProvider()]

	// RON-290: simulators exist only behind an explicit switch. Their secrets
	// have public defaults, so leaving them on by default would let anyone
	// fake a payment. DEMO_MODE turns every simulator on; with it off none is
	// registered, so no channel can route to one.
	if (env.DEMO_MODE) {
		providers.push(new FakePaymentProvider({ secret: env.FAKE_PAYMENT_SECRET }))
		// RON-285 / RON-286: demo-gcash, demo-maya, demo-card, demo-linkbiz.
		for (const brand of DEMO_BRAND_KEYS) {
			providers.push(
				new DemoGatewayProvider({
					brand,
					secret: env.DEMO_GATEWAY_SECRET,
					webBaseUrl: env.APP_WEB_URL,
				})
			)
		}
	} else if (env.PAYMENT_FAKE_ENABLED) {
		// Deprecated alias, kept so existing local setups and tests keep working.
		// It registers only the original fake gateway, never the demo brands.
		logger.warn(
			"PAYMENT_FAKE_ENABLED is deprecated: use DEMO_MODE=true. It still registers the fake gateway only."
		)
		providers.push(new FakePaymentProvider({ secret: env.FAKE_PAYMENT_SECRET }))
	}

	// First real gateway: add it here once the team selects it, e.g.
	// providers.push(new SomeGatewayProvider({ ...credentials from env }))

	return providers
}

/** Looks providers up by code. */
@Injectable()
export class PaymentProviderRegistry {
	private readonly byCode: Map<string, PaymentProvider>

	constructor(@Inject(PAYMENT_PROVIDERS) providers: PaymentProvider[]) {
		this.byCode = new Map()
		for (const provider of providers) {
			if (this.byCode.has(provider.code)) {
				throw new Error(`Two payment providers use the code "${provider.code}"`)
			}
			this.byCode.set(provider.code, provider)
		}
	}

	/** The provider for a code, or undefined when this deployment has none. */
	find(code: string): PaymentProvider | undefined {
		return this.byCode.get(code)
	}

	codes(): string[] {
		return [...this.byCode.keys()]
	}

	/**
	 * A provider a client may pay through online. The onsite cashier provider
	 * (PAY-4) is left out: it has no checkout page, so a payment channel can
	 * never be pointed at it.
	 */
	findOnline(code: string): PaymentProvider | undefined {
		return code === ONSITE_PROVIDER_CODE ? undefined : this.byCode.get(code)
	}

	/**
	 * RON-290: whether payments through this provider are simulated. A code
	 * this deployment does not have is reported by its name: the fake gateway
	 * and every `demo-*` code are simulators even when DEMO_MODE is off now.
	 */
	isSimulated(code: string | null | undefined): boolean {
		if (!code) return false
		const provider = this.byCode.get(code)
		if (provider) return provider.isSimulated === true
		return isSimulatedProviderCode(code)
	}

	/** Codes of the online providers, for the Payment Channels settings screen. */
	onlineCodes(): string[] {
		return this.codes().filter(code => code !== ONSITE_PROVIDER_CODE)
	}
}
