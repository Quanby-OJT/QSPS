import { z } from "zod"

import { ReferenceNumberSchema } from "../bookings/bookings.schema.js"
import { PaymentStatusSchema } from "./payment-status.js"
import { PaymentCodeSchema } from "./payments.schema.js"

/** RON-285: what a person can choose on the mock checkout page. */
export const DEMO_CHECKOUT_OUTCOMES = ["success", "failure", "cancel", "timeout"] as const
export const DemoCheckoutOutcomeSchema = z.enum(DEMO_CHECKOUT_OUTCOMES)

/** A demo gateway transaction number, e.g. GC-261205-7Q4K9M2X. */
export const DemoTransactionNumberSchema = z
	.string()
	.regex(/^[A-Z]{2}-\d{6}-[0-9A-Z]{8}$/, "Not a demo transaction number")

/**
 * The signed link the demo gateway put in its checkout URL. `return` is where
 * the browser goes afterwards; `sig` proves the link came from the gateway,
 * so the return address cannot be swapped for another site.
 */
const signedLink = {
	providerCode: PaymentCodeSchema,
	transactionNumber: DemoTransactionNumberSchema,
	return: z.string().min(1).max(2000),
	sig: z.string().regex(/^[0-9a-f]{64}$/, "Not a checkout signature"),
}

export const DemoCheckoutQuerySchema = z.object(signedLink)

export const DemoCheckoutCompleteSchema = z.object({
	...signedLink,
	outcome: DemoCheckoutOutcomeSchema,
})

/** What the mock checkout page shows. No personal data. */
export const DemoCheckoutSchema = z.object({
	providerCode: z.string(),
	/** Brand key for the logo, e.g. "gcash". */
	brand: z.string(),
	brandName: z.string(),
	colorHint: z.string(),
	transactionNumber: z.string(),
	referenceNumber: ReferenceNumberSchema,
	amountCentavos: z.number().int().min(0),
	status: PaymentStatusSchema,
	/** Always true: this page only exists for simulators. */
	isSimulated: z.literal(true),
})

export const DemoCheckoutResultSchema = z.object({
	outcome: DemoCheckoutOutcomeSchema,
	/** The Payment's status after the signed notification was processed. */
	status: PaymentStatusSchema,
	/** Where to send the browser now: the client's return page. */
	redirectUrl: z.string(),
})

export type DemoCheckoutOutcome = z.infer<typeof DemoCheckoutOutcomeSchema>
export type DemoCheckoutQuery = z.infer<typeof DemoCheckoutQuerySchema>
export type DemoCheckoutComplete = z.infer<typeof DemoCheckoutCompleteSchema>
export type DemoCheckout = z.infer<typeof DemoCheckoutSchema>
export type DemoCheckoutResult = z.infer<typeof DemoCheckoutResultSchema>
