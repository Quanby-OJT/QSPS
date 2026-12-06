import { z } from "zod"

import { BookingStatusSchema, ReferenceNumberSchema } from "../bookings/bookings.schema.js"
import { PaymentStatusSchema } from "./payment-status.js"
import { CheckoutChannelSchema, PaymentCodeSchema } from "./payments.schema.js"

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

const nullableDateField = z
	.union([z.date(), z.string(), z.null()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

/**
 * Self-service payment kiosks (PAY-9, TOR VIII.1). A kiosk is a browser
 * registered by staff; it holds a random device token instead of a user
 * session. With it, the kiosk may look up one unpaid Booking (by Reference
 * Number plus the client's birth date) and pay that Booking for its owner,
 * through the same checkout and `PaymentService` as online payment.
 */

/** 32 random bytes, base64url: what a registered kiosk keeps in its browser. */
export const KioskTokenSchema = z
	.string()
	.regex(/^[A-Za-z0-9_-]{43}$/, "This device is not registered as a kiosk")

/** A Reference Number typed or scanned at the kiosk: trimmed and uppercased. */
const KioskReferenceSchema = z.string().trim().toUpperCase().pipe(ReferenceNumberSchema)

/** YYYY-MM-DD, a real calendar date. */
export const KioskBirthDateSchema = z
	.string()
	.trim()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your birth date")
	.refine(value => {
		const date = new Date(`${value}T00:00:00Z`)
		return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
	}, "Enter your birth date")

/** Proof that the person at the kiosk may pay this Booking. Sent with every kiosk call. */
export const KioskBookingProofSchema = z.object({
	deviceToken: KioskTokenSchema,
	referenceNumber: KioskReferenceSchema,
	birthDate: KioskBirthDateSchema,
})

/** The kiosk asking who it is. Refused (401) unless the token belongs to an active kiosk. */
export const KioskDeviceInputSchema = z.object({ deviceToken: KioskTokenSchema })

export const KioskDeviceSchema = z.object({
	id: z.number().int().positive(),
	name: z.string(),
	locationName: z.string(),
})

/** What the kiosk shows after a successful lookup: the unpaid Booking and its total per channel. */
export const KioskBookingSchema = z.object({
	bookingId: z.number().int().positive(),
	referenceNumber: ReferenceNumberSchema,
	/** Masked ("J*** D***"): enough to recognise, not enough to learn who it is. */
	clientName: z.string(),
	items: z.array(
		z.object({
			serviceName: z.string(),
			locationName: z.string(),
			startsAt: dateField,
			feeCentavos: z.number().int().min(0),
		})
	),
	subtotalCentavos: z.number().int().min(0),
	/** E-wallet and card channels only: cash is paid at the cashier. */
	channels: z.array(CheckoutChannelSchema),
})

export const KioskPayInputSchema = KioskBookingProofSchema.extend({
	channelCode: PaymentCodeSchema,
})

export const KioskCheckoutSchema = z.object({
	paymentId: z.number().int().positive(),
	amountCentavos: z.number().int().min(0),
	checkoutUrl: z.url(),
})

export const KioskPaymentStatusInputSchema = KioskBookingProofSchema.extend({
	paymentId: z.coerce.number().int().positive(),
})

export const KioskPaymentStatusSchema = z.object({
	paymentId: z.number().int().positive(),
	referenceNumber: ReferenceNumberSchema,
	status: PaymentStatusSchema,
	bookingStatus: BookingStatusSchema,
	amountCentavos: z.number().int().min(0),
	/** Set once the Payment succeeded and its e-Receipt exists: the kiosk can print it. */
	receiptNumber: z.string().nullable(),
	/** RON-285: the provider transaction number (e.g. GC-261205-AB12CD34); null when none. */
	transactionNumber: z.string().nullable().default(null),
	/** RON-290: true when the payment went through a demo simulator. */
	isSimulated: z.boolean().default(false),
})

/** A registered kiosk, as payment administrators see it. */
export const KioskDeviceRowSchema = z.object({
	id: z.number().int().positive(),
	name: z.string(),
	locationId: z.number().int().positive(),
	locationName: z.string(),
	registeredByName: z.string(),
	createdAt: dateField,
	lastSeenAt: nullableDateField,
	revokedAt: nullableDateField,
})

export const KioskDeviceListSchema = z.object({ kiosks: z.array(KioskDeviceRowSchema) })

export const RegisterKioskSchema = z.object({
	name: z.string().trim().min(3, "Enter a name for the kiosk").max(80),
	locationId: z.number().int().positive(),
})

/** Shown once: the token is not stored, only its hash. */
export const RegisteredKioskSchema = z.object({
	kiosk: KioskDeviceRowSchema,
	deviceToken: KioskTokenSchema,
})

export const KioskIdParamSchema = z.object({ id: z.coerce.number().int().positive() })

export type KioskBookingProof = z.infer<typeof KioskBookingProofSchema>
export type KioskDeviceInput = z.infer<typeof KioskDeviceInputSchema>
export type KioskDevice = z.infer<typeof KioskDeviceSchema>
export type KioskBooking = z.infer<typeof KioskBookingSchema>
export type KioskPayInput = z.infer<typeof KioskPayInputSchema>
export type KioskCheckout = z.infer<typeof KioskCheckoutSchema>
export type KioskPaymentStatusInput = z.infer<typeof KioskPaymentStatusInputSchema>
export type KioskPaymentStatus = z.infer<typeof KioskPaymentStatusSchema>
export type KioskDeviceRow = z.infer<typeof KioskDeviceRowSchema>
export type KioskDeviceList = z.infer<typeof KioskDeviceListSchema>
export type RegisterKioskInput = z.infer<typeof RegisterKioskSchema>
export type RegisteredKiosk = z.infer<typeof RegisteredKioskSchema>
