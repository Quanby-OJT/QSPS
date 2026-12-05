import { ONSITE_PROVIDER_CODE } from "./providers/payment-provider"

/**
 * RON-285: the transaction number a client and staff see for a payment: the
 * gateway's own reference (for the demo gateways, the number they generate,
 * e.g. GC-261205-7Q4K9M2X). Onsite payments have none; their receipt number
 * is the record. The same function feeds the return page, the e-Receipt,
 * cashier search, the transaction monitor and the sales report, so the
 * number is identical everywhere.
 */
export function transactionNumberOf(payment: {
	providerCode?: string | null
	providerReference?: string | null
}): string | null {
	if (!payment.providerReference || payment.providerCode === ONSITE_PROVIDER_CODE) return null
	return payment.providerReference
}

/**
 * RON-285: the shape of a demo gateway's transaction number: brand prefix,
 * Manila date (YYMMDD) and 8 random characters, e.g. GC-261205-7Q4K9M2X.
 * Prefixes: GC (GCash), MY (Maya), CD (card), LB (Landbank Link.Biz).
 */
export const DEMO_TRANSACTION_NUMBER_PATTERN = /^(GC|MY|CD|LB)-\d{6}-[0-9A-Z]{8}$/
