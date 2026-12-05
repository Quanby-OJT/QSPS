import { z } from "zod"

import { BookingStatusSchema, ReferenceNumberSchema } from "../bookings/bookings.schema.js"
import { PAYMENT_STATUSES, PaymentStatusSchema } from "./payment-status.js"

export { PAYMENT_STATUSES, PaymentStatusSchema }

/** A provider or channel code: lowercase letters, digits and dashes, e.g. "fake", "linkbiz". */
export const PaymentCodeSchema = z
	.string()
	.regex(/^[a-z][a-z0-9-]{1,31}$/, "Codes are lowercase letters, digits and dashes")

/**
 * Pay one Booking online with an enabled payment channel (PAY-5). The channel
 * decides the provider and the convenience fee.
 */
export const CreatePaymentSchema = z.object({
	bookingId: z.number().int().positive(),
	channelCode: PaymentCodeSchema,
})

/** What the client needs to go to the provider's hosted checkout. */
export const PaymentCheckoutSchema = z.object({
	paymentId: z.number().int().positive(),
	status: PaymentStatusSchema,
	amountCentavos: z.number().int().min(0),
	convenienceFeeCentavos: z.number().int().min(0),
	checkoutUrl: z.url(),
})

export const PaymentIdParamSchema = z.object({
	paymentId: z.coerce.number().int().positive(),
})

/**
 * A Payment as the return page sees it. The page polls this until the
 * Payment leaves `initiated` / `pending`; it never changes anything itself.
 */
export const PaymentStatusResponseSchema = z.object({
	paymentId: z.number().int().positive(),
	bookingId: z.number().int().positive(),
	referenceNumber: ReferenceNumberSchema,
	status: PaymentStatusSchema,
	bookingStatus: BookingStatusSchema,
	amountCentavos: z.number().int().min(0),
	/** Set once the Payment succeeded and its e-Receipt exists (PAY-2). */
	receiptNumber: z.string().nullable(),
	/** RON-285: the channel the client picked, so the return page can offer a retry. */
	channelCode: z.string().nullable().default(null),
	/**
	 * RON-285: the gateway's transaction number (for the demo gateways, the
	 * number they generate). The same value is printed on the e-Receipt and
	 * shown in history, cashier search, the transaction monitor and the sales
	 * report. Null for onsite payments and before checkout opened.
	 */
	transactionNumber: z.string().nullable().default(null),
	/** RON-290: taken through a simulator; show it as Demo. */
	isSimulated: z.boolean().default(false),
})

/** A Receipt Verification Token: 128 random bits, base64url (22 characters). */
export const ReceiptTokenSchema = z
	.string()
	.regex(/^[A-Za-z0-9_-]{22}$/, "Not a receipt verification token")

export const ReceiptTokenParamSchema = z.object({ token: ReceiptTokenSchema })

/**
 * What the public verification page shows for a scanned receipt QR code.
 * Read from the database, never from the PDF; carries no personal data.
 */
export const ReceiptVerificationSchema = z.object({
	receiptNumber: z.string(),
	amountCentavos: z.number().int().min(0),
	issuedAt: z
		.union([z.date(), z.string()])
		.transform(value => (typeof value === "string" ? new Date(value) : value)),
	/** `valid` while the money is kept; `refunded` once the Payment is refunded. */
	status: z.enum(["valid", "refunded"]),
	/** RON-290: a demo receipt for a simulated payment; no real money was paid. */
	isSimulated: z.boolean().default(false),
})

/** Largest fixed convenience fee accepted: PHP 10,000.00. */
export const MAX_CONVENIENCE_FEE_CENTAVOS = 1_000_000

/** A channel as the settings screen shows and edits it (PAY-5). */
export const PaymentChannelSchema = z.object({
	code: PaymentCodeSchema,
	name: z.string(),
	/** The provider that serves the channel; null until one is assigned. */
	providerCode: z.string().nullable(),
	convenienceFeeCentavos: z.number().int().min(0),
	/** Percentage of the Service fees, in basis points (250 = 2.5%). */
	convenienceFeeBps: z.number().int().min(0),
	isEnabled: z.boolean(),
	/** RON-290: the provider is a simulator (fake or demo gateway); shown as Demo. */
	isSimulated: z.boolean().default(false),
})

/** The settings screen: every channel, and the providers this deployment has. */
export const PaymentChannelSettingsSchema = z.object({
	channels: z.array(PaymentChannelSchema),
	providerCodes: z.array(z.string()),
	/** RON-290: the provider codes in `providerCodes` that are simulators. */
	simulatedProviderCodes: z.array(z.string()).default([]),
})

/** Change one channel. The whole row is sent, so the audit shows old and new values. */
export const UpdatePaymentChannelSchema = z
	.object({
		code: PaymentCodeSchema,
		name: z.string().trim().min(1, "Enter a name").max(60),
		providerCode: PaymentCodeSchema.nullable(),
		convenienceFeeCentavos: z.number().int().min(0).max(MAX_CONVENIENCE_FEE_CENTAVOS),
		convenienceFeeBps: z.number().int().min(0).max(10_000),
		isEnabled: z.boolean(),
	})
	.refine(input => !input.isEnabled || input.providerCode !== null, {
		message: "Choose a provider before enabling the channel",
		path: ["providerCode"],
	})

export const CheckoutChannelsParamSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
})

/** One channel offered at checkout, with its fee worked out for this booking. */
export const CheckoutChannelSchema = z.object({
	code: PaymentCodeSchema,
	name: z.string(),
	convenienceFeeCentavos: z.number().int().min(0),
	totalCentavos: z.number().int().min(0),
	/**
	 * RON-285: brand key the clients map to a logo ("gcash", "maya", "card",
	 * "linkbiz"); null when the provider has no brand of its own.
	 */
	brand: z.string().nullable().default(null),
	/** RON-285: brand colour hint as #rrggbb; null when none. */
	colorHint: z.string().nullable().default(null),
	/** RON-290: a simulator serves this channel; show a "Demo" marker beside it. */
	isSimulated: z.boolean().default(false),
})

/** What the client sees before paying: Service fees, then each channel's fee and total. */
export const CheckoutChannelsSchema = z.object({
	bookingId: z.number().int().positive(),
	subtotalCentavos: z.number().int().min(0),
	channels: z.array(CheckoutChannelSchema),
})

export type PaymentStatus = z.infer<typeof PaymentStatusSchema>
export type CreatePaymentInput = z.infer<typeof CreatePaymentSchema>
export type PaymentCheckout = z.infer<typeof PaymentCheckoutSchema>
export type PaymentStatusResponse = z.infer<typeof PaymentStatusResponseSchema>
export type ReceiptVerification = z.infer<typeof ReceiptVerificationSchema>
export type PaymentChannel = z.infer<typeof PaymentChannelSchema>
export type PaymentChannelSettings = z.infer<typeof PaymentChannelSettingsSchema>
export type UpdatePaymentChannelInput = z.infer<typeof UpdatePaymentChannelSchema>
export type CheckoutChannel = z.infer<typeof CheckoutChannelSchema>
export type CheckoutChannels = z.infer<typeof CheckoutChannelsSchema>
