import { z } from "zod"

const date = z.iso.date().refine(value => value >= "1900-01-01" && value <= "9998-12-31", {
	message: "Enter a date from 1900 to 9998.",
})

/**
 * RON-290: which payments a report counts by their demo flag. `include`
 * (the default) counts everything, `exclude` leaves simulated payments out,
 * `only` shows just them.
 */
export const SIMULATED_FILTERS = ["include", "exclude", "only"] as const
export const SimulatedFilterSchema = z.enum(SIMULATED_FILTERS)
export type SimulatedFilter = z.infer<typeof SimulatedFilterSchema>

const range = {
	dateFrom: date,
	dateTo: date,
	locationId: z.coerce.number().int().positive().optional(),
	serviceCategoryId: z.coerce.number().int().positive().optional(),
	channel: z.string().trim().min(1).max(80).optional(),
	cashier: z.string().trim().min(1).max(200).optional(),
	simulated: SimulatedFilterSchema.optional(),
}

function validRange(input: { dateFrom: string; dateTo: string }) {
	return input.dateFrom <= input.dateTo
}
const rangeError = { path: ["dateTo"], message: "End date must be on or after the start date." }

export const SalesReportQuerySchema = z
	.object({
		...range,
		collectionsPage: z.coerce.number().int().min(1).max(1_000_000).default(1),
		adjustmentsPage: z.coerce.number().int().min(1).max(1_000_000).default(1),
	})
	.refine(validRange, rangeError)

export const SalesReportExportSchema = z
	.object({
		...range,
		format: z.enum(["csv", "xlsx", "pdf"]),
	})
	.refine(validRange, rangeError)

export type SalesReportQuery = z.infer<typeof SalesReportQuerySchema>
export type SalesReportExport = z.infer<typeof SalesReportExportSchema>
export type SalesReportFilters = Omit<SalesReportExport, "format">

const amounts = {
	feeCentavos: z.number().int(),
	convenienceFeeCentavos: z.number().int(),
	totalCentavos: z.number().int(),
}
const totals = z.object({ ...amounts, count: z.number().int().nonnegative() })
const row = z.object({
	...amounts,
	paymentId: z.number().int(),
	receivedAt: z.string(),
	/** RPT-2: when a refund or forfeiture was settled (it counts in that range); null for a collection. */
	adjustedAt: z.string().nullable(),
	receiptNumber: z.string().nullable(),
	referenceNumber: z.string(),
	client: z.string(),
	services: z.array(z.string()),
	channel: z.string(),
	/** RON-285: the gateway transaction number; null for onsite and legacy payments. */
	transactionNumber: z.string().nullable().default(null),
	/** RON-290: a simulated (demo) payment. */
	isSimulated: z.boolean().default(false),
	cashier: z.string().nullable(),
	section: z.enum(["collection", "refund", "forfeiture"]),
})

export const SalesReportSchema = z.object({
	collections: z.array(row),
	adjustments: z.array(row),
	pageSize: z.number().int().positive(),
	/** Every payment received in the range, including ones refunded or forfeited later. */
	collected: totals,
	/** Collected, less the refunds and forfeitures settled in the range. */
	net: totals,
	refunds: totals,
	forfeitures: totals,
	channelSubtotals: z.array(totals.extend({ channel: z.string() })),
})

export type SalesReport = z.infer<typeof SalesReportSchema>
export type SalesReportRow = z.infer<typeof row>
export type SalesReportTotals = z.infer<typeof totals>
