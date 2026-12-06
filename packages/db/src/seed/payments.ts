import { createHash } from "node:crypto"

import { isSimulatedProviderCode } from "@repo/contracts/demo-mode"

import type { payments } from "../schema.js"

/**
 * The only way the demo seed builds a `payments` row (RON-283).
 *
 * Integration (section 9 item 2): gateway payments are flagged
 * `is_simulated` by the same rule the API uses (`fake` or `demo-*` provider,
 * `isSimulatedProviderCode`), so reports can exclude them. Cashier (onsite)
 * payments are never simulated. Every seeded payment picks the flag up
 * because none is built anywhere else.
 */

/** The seeded gateway channels and the demo gateway (WT-A, RON-285) that serves each. */
export const DEMO_CHANNEL_PROVIDERS = {
	gcash: "demo-gcash",
	maya: "demo-maya",
	card: "demo-card",
	linkbiz: "demo-linkbiz",
} as const

export type DemoGatewayChannel = keyof typeof DEMO_CHANNEL_PROVIDERS

/** Transaction-number prefix of each demo gateway (apps/backend .../providers/demo). */
const DEMO_TRANSACTION_PREFIXES: Record<DemoGatewayChannel, string> = {
	gcash: "GC",
	maya: "MY",
	card: "CD",
	linkbiz: "LB",
}

const TRANSACTION_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"

/**
 * A demo gateway's transaction number in WT-A's format
 * (`GC-YYMMDD-XXXXXXXX`, see DEMO_TRANSACTION_NUMBER_PATTERN in the backend):
 * brand prefix, the Manila day, then 8 characters derived from a stable key,
 * so a re-run of the seed produces the same number.
 */
export function seedTransactionNumber(
	channel: DemoGatewayChannel,
	manilaYymmdd: string,
	key: string
): string {
	const digest = createHash("sha256").update(`qsps-demo-seed-txn:${key}`).digest()
	let suffix = ""
	for (let index = 0; index < 8; index += 1) {
		suffix += TRANSACTION_ALPHABET[(digest[index] ?? 0) % TRANSACTION_ALPHABET.length]
	}
	return `${DEMO_TRANSACTION_PREFIXES[channel]}-${manilaYymmdd}-${suffix}`
}

export type SeedPaymentStatus =
	| "initiated"
	| "pending"
	| "succeeded"
	| "failed"
	| "expired"
	| "refunded"

interface SeedPaymentBase {
	bookingId: number
	/** Full amount charged: the booking total plus the convenience fee. */
	amountCentavos: number
	status: SeedPaymentStatus
	createdAt: Date
	updatedAt?: Date
	needsReview?: boolean
	reviewResolution?: "rebooked" | "refund_requested" | null
	reviewNote?: string | null
	rebookedBookingId?: number | null
	reviewedBy?: string | null
	reviewedAt?: Date | null
}

/** Taken at a BOQ cashier (PAY-4). Same channel/provider codes as `PaymentService.collectOnsite`. */
export interface SeedOnsitePayment extends SeedPaymentBase {
	kind: "onsite"
	collectedBy: string
	tenderType: "cash" | "card" | "check"
	/** Becomes `onsite_<key>`, unique per provider. */
	referenceKey: string
}

/** Paid online through a gateway channel (gcash, maya, card, linkbiz). */
export interface SeedGatewayPayment extends SeedPaymentBase {
	kind: "gateway"
	channelCode: string
	/** The provider serving the channel: a demo gateway (`demo-gcash`, ...) in seeded data. */
	providerCode: string
	convenienceFeeCentavos: number
	/** Becomes the provider reference (the transaction number), unique per provider. */
	referenceKey: string
}

export type SeedPaymentInput = SeedOnsitePayment | SeedGatewayPayment

export function buildSeedPayment(input: SeedPaymentInput): typeof payments.$inferInsert {
	const common = {
		bookingId: input.bookingId,
		amountCentavos: input.amountCentavos,
		status: input.status,
		needsReview: input.needsReview ?? false,
		reviewResolution: input.reviewResolution ?? null,
		reviewNote: input.reviewNote ?? null,
		rebookedBookingId: input.rebookedBookingId ?? null,
		reviewedBy: input.reviewedBy ?? null,
		reviewedAt: input.reviewedAt ?? null,
		createdAt: input.createdAt,
		updatedAt: input.updatedAt ?? input.createdAt,
	}

	if (input.kind === "onsite") {
		return {
			...common,
			channelCode: "onsite",
			providerCode: "onsite",
			providerReference: `onsite_${input.referenceKey}`,
			convenienceFeeCentavos: 0,
			collectedBy: input.collectedBy,
			tenderType: input.tenderType,
			isSimulated: false,
		}
	}

	return {
		...common,
		channelCode: input.channelCode,
		providerCode: input.providerCode,
		providerReference: input.referenceKey,
		convenienceFeeCentavos: input.convenienceFeeCentavos,
		collectedBy: null,
		tenderType: null,
		isSimulated: isSimulatedProviderCode(input.providerCode),
	}
}
