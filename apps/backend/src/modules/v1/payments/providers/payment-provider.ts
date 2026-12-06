import { isSimulatedProviderCode as sharedIsSimulatedProviderCode } from "@repo/contracts/demo-mode"

/**
 * The one interface every payment gateway sits behind (PRD decision B2,
 * TOR §X.D: no lock-in).
 *
 * Nothing outside `providers/<gateway-code>/` may import a gateway's own
 * types; the rest of the system sees only what is declared here. Adding a
 * gateway means a new folder that implements this interface, passes the
 * shared contract tests (payment-provider.contract-spec.ts) and has one entry in
 * provider-registry.ts.
 */

/** What the provider reports about a payment, in our own words. */
export type ProviderPaymentStatus = "pending" | "succeeded" | "failed" | "expired"

export interface CreateCheckoutInput {
	/** Our Payment id. Providers usually echo it back as a merchant reference. */
	paymentId: number
	/** The Booking's Reference Number, shown to the client on the checkout page. */
	referenceNumber: string
	/** The exact amount to charge, in centavos (PHP). */
	amountCentavos: number
	/** Short text shown on the checkout page. Must not contain personal data. */
	description: string
	/** Where the provider sends the client's browser afterwards. */
	returnUrl: string
	/** Where the provider sends its server-to-server notification. */
	notifyUrl: string
}

export interface CheckoutSession {
	/** The provider's id for this payment; used to match its notifications. */
	providerReference: string
	/** The provider's hosted checkout page. */
	checkoutUrl: string
}

/** A provider notification exactly as it reached us. */
export interface RawNotification {
	/** Header names in lower case. */
	headers: Record<string, string | undefined>
	/** The body bytes as sent, decoded as UTF-8. Signatures are computed over this. */
	rawBody: string
}

export interface ParsedNotification {
	/**
	 * The provider's id for this notification, used to drop redeliveries.
	 * Null when it cannot be read; the caller then uses a hash of the body.
	 */
	eventId: string | null
	/** Which payment it is about. Null when it cannot be read. */
	providerReference: string | null
	status: ProviderPaymentStatus | null
	/** The amount the provider says was paid, in centavos. */
	amountCentavos: number | null
	/** True only when the signature was checked and matched. */
	signatureValid: boolean
	/** The body as stored in payment_events. */
	payload: unknown
}

export interface ProviderStatusResult {
	status: ProviderPaymentStatus
	amountCentavos: number | null
}

/**
 * RON-285: how checkout presents a provider's brand. Hints only: the clients
 * draw their own logo for `brand` and may ignore the colour.
 */
export interface ProviderDisplay {
	/** Brand key the clients map to a logo, e.g. "gcash", "maya", "card", "linkbiz". */
	brand: string
	/** Brand name shown to the client, e.g. "GCash". */
	brandName: string
	/** Brand colour as #rrggbb. */
	colorHint: string
}

/** RON-285: what a person can choose on the mock checkout page. */
export const SIMULATED_OUTCOMES = ["success", "failure", "cancel", "timeout"] as const
export type SimulatedOutcome = (typeof SIMULATED_OUTCOMES)[number]

/** RON-285: the mock checkout side of a simulated gateway. */
export interface CheckoutSimulator {
	/** True when the checkout link's signature matches this reference and return URL. */
	verifyCheckoutLink(providerReference: string, returnUrl: string, signature: string): boolean
	/** The signed notification the gateway sends for the chosen outcome. */
	notificationFor(input: {
		providerReference: string
		outcome: SimulatedOutcome
		amountCentavos: number
	}): RawNotification
}

export interface PaymentProvider {
	/** Lowercase code, e.g. "fake", "linkbiz". Stored on every payment. */
	readonly code: string

	/**
	 * RON-290: true for a simulator (the fake and demo gateways). Every payment
	 * it takes is stored with `is_simulated = true` and shown as Demo.
	 * Real gateways leave it unset.
	 */
	readonly isSimulated?: boolean

	/** RON-285: the brand checkout shows; unset for gateways with no brand of their own. */
	readonly display?: ProviderDisplay

	/**
	 * RON-285: only the demo gateways have one. It backs the mock checkout
	 * page: checking its signed link, and producing the signed notification
	 * the gateway would send for the outcome the person chose.
	 */
	readonly simulator?: CheckoutSimulator

	/** Open a hosted checkout for the exact amount. */
	createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession>

	/**
	 * Read and verify a notification. Must never throw: a malformed or forged
	 * notification comes back with `signatureValid: false` so it can still be
	 * stored and alerted on.
	 */
	parseNotification(notification: RawNotification): ParsedNotification

	/** Ask the provider for a payment's current status (used by PAY-6). */
	queryStatus(providerReference: string): Promise<ProviderStatusResult>
}

/**
 * The provider code of payments taken at a BOQ cashier (PAY-4). Fixed by
 * DOMAIN-MODEL.md, and declared here so the payment service can name it
 * without importing the adapter (the gateway boundary rule).
 */
export const ONSITE_PROVIDER_CODE = "onsite"

/**
 * RON-292 (R210): the provider code of a payment staff marked paid by hand
 * (a `bookings.all:override` override). Not a gateway: nothing is charged and
 * no adapter is registered for it. Never simulated, and reported as its own
 * channel (`manual`) apart from gateway and cashier payments.
 */
export const MANUAL_PROVIDER_CODE = "manual"

/**
 * RON-290: provider codes that only ever belong to simulators: the original
 * fake gateway and the demo brands (`demo-gcash`, `demo-maya`, ...). Used to
 * flag stored payments whose provider is not registered right now, and by
 * the backfill in the demo_payments_schema migration (same rule). The rule
 * lives in `@repo/contracts` so the demo seed flags its payments the same way.
 */
export function isSimulatedProviderCode(code: string): boolean {
	return sharedIsSimulatedProviderCode(code)
}

/** Nest injection token for the registry's provider list. */
export const PAYMENT_PROVIDERS = Symbol("PAYMENT_PROVIDERS")
