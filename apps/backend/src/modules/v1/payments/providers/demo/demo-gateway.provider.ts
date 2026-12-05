import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"

import type {
	CheckoutSession,
	CheckoutSimulator,
	CreateCheckoutInput,
	ParsedNotification,
	PaymentProvider,
	ProviderDisplay,
	ProviderPaymentStatus,
	ProviderStatusResult,
	RawNotification,
	SimulatedOutcome,
} from "../payment-provider"

/** The header the demo gateways sign their notifications in. */
export const DEMO_SIGNATURE_HEADER = "x-demo-signature"

/**
 * The demo brands (RON-285 GCash, Maya, card; RON-286 Landbank Link.Biz).
 * `prefix` starts every transaction number the brand generates.
 */
export const DEMO_BRANDS = {
	gcash: { prefix: "GC", brandName: "GCash", colorHint: "#007dfe" },
	maya: { prefix: "MY", brandName: "Maya", colorHint: "#00b464" },
	card: { prefix: "CD", brandName: "Credit/Debit Card", colorHint: "#1a1f71" },
	linkbiz: { prefix: "LB", brandName: "Landbank Link.Biz", colorHint: "#00843d" },
} as const

export type DemoBrand = keyof typeof DEMO_BRANDS

export const DEMO_BRAND_KEYS = Object.keys(DEMO_BRANDS) as DemoBrand[]

/** What each simulated outcome reports to QSPS. Cancel is a failed payment to the gateway. */
const OUTCOME_STATUS: Record<SimulatedOutcome, ProviderPaymentStatus> = {
	success: "succeeded",
	failure: "failed",
	cancel: "failed",
	timeout: "expired",
}

const STATUSES: readonly ProviderPaymentStatus[] = ["pending", "succeeded", "failed", "expired"]

/** Crockford-style alphabet: no I, L, O or U, so a number read aloud is not misheard. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

/** The notification body the demo gateways send. */
export interface DemoNotificationBody {
	eventId: string
	reference: string
	status: ProviderPaymentStatus
	amountCentavos: number
	/** What the person chose on the mock page; informational only. */
	outcome?: SimulatedOutcome
}

/** Hex HMAC-SHA256: how the demo gateways sign notifications and checkout links. */
export function signDemo(secret: string, text: string): string {
	return createHmac("sha256", secret).update(text, "utf8").digest("hex")
}

function sameSignature(expected: string, received: string | undefined): boolean {
	if (!received) return false
	const a = Buffer.from(expected, "utf8")
	const b = Buffer.from(received, "utf8")
	return a.length === b.length && timingSafeEqual(a, b)
}

/** YYMMDD of an instant in Manila. */
function manilaYymmdd(instant: Date): string {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "2-digit",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(instant)
	const part = (type: string) => parts.find(p => p.type === type)?.value ?? "00"
	return `${part("year")}${part("month")}${part("day")}`
}

/** 8 random characters from ALPHABET. */
function randomSuffix(): string {
	const bytes = randomBytes(8)
	let text = ""
	for (const byte of bytes) text += ALPHABET[byte % ALPHABET.length]
	return text
}

function readBody(value: unknown): Partial<DemoNotificationBody> {
	if (typeof value !== "object" || value === null) return {}
	const body = value as Record<string, unknown>
	return {
		eventId: typeof body.eventId === "string" ? body.eventId : undefined,
		reference: typeof body.reference === "string" ? body.reference : undefined,
		status: STATUSES.includes(body.status as ProviderPaymentStatus)
			? (body.status as ProviderPaymentStatus)
			: undefined,
		amountCentavos: Number.isInteger(body.amountCentavos)
			? (body.amountCentavos as number)
			: undefined,
	}
}

export interface DemoGatewayOptions {
	brand: DemoBrand
	/** Signs notifications and mock-checkout links (DEMO_GATEWAY_SECRET). */
	secret: string
	/** The web app's base URL; the mock checkout page lives under /demo-checkout. */
	webBaseUrl: string
	/** For tests. */
	now?: () => Date
}

/**
 * A simulated payment gateway for the demo (RON-285, RON-286). One class,
 * parameterised by brand: `demo-gcash`, `demo-maya`, `demo-card` and
 * `demo-linkbiz`. No real money moves.
 *
 * Checkout sends the client to the mock page in the web app
 * (`/demo-checkout/{code}/{transactionNumber}`), where they choose Success,
 * Failure, Cancel or Timeout. The API then signs a notification exactly like
 * a real gateway would and processes it through the normal notification
 * path, so a bad signature is refused and a redelivery is not double-posted.
 *
 * The transaction number it generates (e.g. GC-261205-7Q4K9M2X) is the
 * provider reference stored on the Payment, so the same number appears on
 * the return page, receipt, cashier search, transaction monitor and reports.
 * Registered only while DEMO_MODE is on (provider-registry.ts).
 */
export class DemoGatewayProvider implements PaymentProvider {
	readonly code: string
	readonly isSimulated = true
	readonly display: ProviderDisplay
	readonly simulator: CheckoutSimulator

	private readonly prefix: string
	private readonly secret: string
	private readonly webBaseUrl: string
	private readonly now: () => Date
	private readonly statuses = new Map<string, ProviderStatusResult>()

	constructor(options: DemoGatewayOptions) {
		const brand = DEMO_BRANDS[options.brand]
		this.code = `demo-${options.brand}`
		this.prefix = brand.prefix
		this.display = { brand: options.brand, brandName: brand.brandName, colorHint: brand.colorHint }
		this.secret = options.secret
		this.webBaseUrl = options.webBaseUrl.replace(/\/+$/, "")
		this.now = options.now ?? (() => new Date())
		this.simulator = {
			verifyCheckoutLink: (reference, returnUrl, signature) =>
				sameSignature(this.linkSignature(reference, returnUrl), signature),
			notificationFor: input => this.notificationFor(input),
		}
	}

	/** A new transaction number: brand prefix, Manila date, 8 random characters. */
	newTransactionNumber(): string {
		return `${this.prefix}-${manilaYymmdd(this.now())}-${randomSuffix()}`
	}

	async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession> {
		let providerReference = this.newTransactionNumber()
		while (this.statuses.has(providerReference)) providerReference = this.newTransactionNumber()
		this.statuses.set(providerReference, {
			status: "pending",
			amountCentavos: input.amountCentavos,
		})
		const query = new URLSearchParams({
			return: input.returnUrl,
			sig: this.linkSignature(providerReference, input.returnUrl),
		})
		return {
			providerReference,
			checkoutUrl: `${this.webBaseUrl}/demo-checkout/${this.code}/${providerReference}?${query.toString()}`,
		}
	}

	parseNotification(notification: RawNotification): ParsedNotification {
		const signatureValid = sameSignature(
			signDemo(this.secret, notification.rawBody),
			notification.headers[DEMO_SIGNATURE_HEADER]
		)

		let payload: unknown = notification.rawBody
		try {
			payload = JSON.parse(notification.rawBody) as unknown
		} catch {
			// Not JSON: kept as text so the event can still be stored.
		}
		const body = readBody(payload)

		if (signatureValid && body.reference && body.status) {
			this.statuses.set(body.reference, {
				status: body.status,
				amountCentavos: body.amountCentavos ?? null,
			})
		}

		return {
			eventId: body.eventId ?? null,
			providerReference: body.reference ?? null,
			status: body.status ?? null,
			amountCentavos: body.amountCentavos ?? null,
			signatureValid,
			payload,
		}
	}

	async queryStatus(providerReference: string): Promise<ProviderStatusResult> {
		return this.statuses.get(providerReference) ?? { status: "pending", amountCentavos: null }
	}

	/** Signs the mock-checkout link so its return URL cannot be swapped (no open redirect). */
	private linkSignature(reference: string, returnUrl: string): string {
		return signDemo(this.secret, `checkout|${this.code}|${reference}|${returnUrl}`)
	}

	/**
	 * The signed notification this gateway sends for an outcome. The event id
	 * is fixed per transaction and outcome, so pressing a button twice (or a
	 * redelivery) is recognised as a duplicate and never posted twice.
	 */
	private notificationFor(input: {
		providerReference: string
		outcome: SimulatedOutcome
		amountCentavos: number
	}): RawNotification {
		const body: DemoNotificationBody = {
			eventId: `${this.code}:${input.providerReference}:${input.outcome}`,
			reference: input.providerReference,
			status: OUTCOME_STATUS[input.outcome],
			amountCentavos: input.amountCentavos,
			outcome: input.outcome,
		}
		const rawBody = JSON.stringify(body)
		return { headers: { [DEMO_SIGNATURE_HEADER]: signDemo(this.secret, rawBody) }, rawBody }
	}
}
