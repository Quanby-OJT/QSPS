import type { payments } from "../schema.js"

/**
 * The only way the demo seed builds a `payments` row (RON-283).
 *
 * WT-A adds the simulated-payment flag in its own migration; this helper
 * deliberately knows nothing about it. After A is merged, the integration
 * branch sets the flag here for gateway payments (section 9 item 2), and
 * every seeded payment picks it up because none is built anywhere else.
 */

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
	/** The provider serving the channel; the fake gateway in dev/demo. */
	providerCode: string
	convenienceFeeCentavos: number
	/** Becomes the provider reference, unique per provider. */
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
	}
}
