import { z } from "zod"

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-05")
const providerCode = z
	.string()
	.trim()
	.min(1)
	.max(64)
	.regex(/^[a-z0-9-]+$/, "Lowercase letters, digits and dashes only")

/**
 * RON-287: how a settlement line compared with QSPS payments.
 * - `matched`: same transaction number and amount.
 * - `amount_mismatch`: the payment exists but the settled amount differs.
 * - `unknown_reference`: no QSPS payment from this provider that day has it.
 * - `missing_in_file`: QSPS recorded the payment, the file left it out.
 * - `duplicate`: the file lists the same transaction number again.
 */
export const SETTLEMENT_LINE_STATUSES = [
	"matched",
	"amount_mismatch",
	"unknown_reference",
	"missing_in_file",
	"duplicate",
] as const
export const SettlementLineStatusSchema = z.enum(SETTLEMENT_LINE_STATUSES)

/** How staff closed a mismatch. The money itself moves outside QSPS. */
export const SETTLEMENT_RESOLUTIONS = ["accepted", "provider_corrected", "written_off"] as const
export const SettlementResolutionSchema = z.enum(SETTLEMENT_RESOLUTIONS)

/** Settlement file formats QSPS reads. Only the demo CSV today; a real parser adds its code. */
export const SETTLEMENT_PARSERS = ["demo-csv"] as const
export const SettlementParserCodeSchema = z.enum(SETTLEMENT_PARSERS)

export const SettlementLineSchema = z.object({
	id: z.number().int().positive(),
	lineNumber: z.number().int().positive().nullable(),
	providerReference: z.string(),
	settledAmountCentavos: z.number().int().nullable(),
	expectedAmountCentavos: z.number().int().nullable(),
	paymentId: z.number().int().positive().nullable(),
	channelCode: z.string().nullable(),
	status: SettlementLineStatusSchema,
	resolution: SettlementResolutionSchema.nullable(),
	resolutionNote: z.string().nullable(),
	resolvedAt: dateField.nullable(),
	isSimulated: z.boolean(),
})

export const SettlementBatchSummarySchema = z.object({
	id: z.number().int().positive(),
	providerCode: z.string(),
	parserCode: z.string(),
	settlementDate: isoDay,
	fileName: z.string(),
	lineCount: z.number().int().min(0),
	settledTotalCentavos: z.number().int(),
	expectedTotalCentavos: z.number().int(),
	matchedCount: z.number().int().min(0),
	mismatchCount: z.number().int().min(0),
	/** Mismatches not resolved yet. */
	openCount: z.number().int().min(0),
	isSimulated: z.boolean(),
	importedAt: dateField,
})

export const SettlementBatchSchema = SettlementBatchSummarySchema.extend({
	lines: z.array(SettlementLineSchema),
})

export const SettlementBatchListSchema = z.object({
	batches: z.array(SettlementBatchSummarySchema),
})

export const SettlementListQuerySchema = z.object({
	dateFrom: isoDay.optional(),
	dateTo: isoDay.optional(),
	providerCode: providerCode.optional(),
})

export const SettlementBatchIdSchema = z.object({
	batchId: z.coerce.number().int().positive(),
})

/** At most 2 MB of text; a day's settlement file is far smaller. */
export const ImportSettlementSchema = z.object({
	parserCode: SettlementParserCodeSchema,
	fileName: z.string().trim().min(1).max(200),
	content: z.string().min(1).max(2_000_000),
})

export const ResolveSettlementLineSchema = z.object({
	lineId: z.coerce.number().int().positive(),
	resolution: SettlementResolutionSchema,
	note: z.string().trim().min(3, "Say what was done").max(1000),
})

/** RON-287 demo only: how many of each mismatch the generator injects. */
export const GenerateDemoSettlementSchema = z.object({
	providerCode,
	settlementDate: isoDay,
	mismatches: z
		.object({
			amount: z.number().int().min(0).max(20).default(0),
			missing: z.number().int().min(0).max(20).default(0),
			unknown: z.number().int().min(0).max(20).default(0),
			duplicate: z.number().int().min(0).max(20).default(0),
		})
		.default({ amount: 0, missing: 0, unknown: 0, duplicate: 0 }),
})

export const DemoSettlementFileSchema = z.object({
	parserCode: SettlementParserCodeSchema,
	fileName: z.string(),
	content: z.string(),
	/** Payments the file is built from, before mismatches were injected. */
	paymentCount: z.number().int().min(0),
	injected: z.object({
		amount: z.number().int().min(0),
		missing: z.number().int().min(0),
		unknown: z.number().int().min(0),
		duplicate: z.number().int().min(0),
	}),
})

export const ReconciliationReportQuerySchema = z.object({
	dateFrom: isoDay,
	dateTo: isoDay,
})

/** One day and channel: what QSPS recorded against what providers settled. */
export const ReconciliationReportRowSchema = z.object({
	date: isoDay,
	channelCode: z.string(),
	providerCode: z.string(),
	expectedCount: z.number().int().min(0),
	expectedTotalCentavos: z.number().int(),
	/** Null when no settlement file was imported for that provider and day. */
	settledCount: z.number().int().min(0).nullable(),
	settledTotalCentavos: z.number().int().nullable(),
	differenceCentavos: z.number().int().nullable(),
	mismatchCount: z.number().int().min(0),
	openCount: z.number().int().min(0),
	isSimulated: z.boolean(),
})

export const ReconciliationReportSchema = z.object({
	rows: z.array(ReconciliationReportRowSchema),
})

export type SettlementLineStatus = z.infer<typeof SettlementLineStatusSchema>
export type SettlementResolution = z.infer<typeof SettlementResolutionSchema>
export type SettlementParserCode = z.infer<typeof SettlementParserCodeSchema>
export type SettlementLine = z.infer<typeof SettlementLineSchema>
export type SettlementBatchSummary = z.infer<typeof SettlementBatchSummarySchema>
export type SettlementBatch = z.infer<typeof SettlementBatchSchema>
export type SettlementBatchList = z.infer<typeof SettlementBatchListSchema>
export type SettlementListQuery = z.infer<typeof SettlementListQuerySchema>
export type ImportSettlementInput = z.infer<typeof ImportSettlementSchema>
export type ResolveSettlementLineInput = z.infer<typeof ResolveSettlementLineSchema>
export type GenerateDemoSettlementInput = z.input<typeof GenerateDemoSettlementSchema>
export type GenerateDemoSettlement = z.infer<typeof GenerateDemoSettlementSchema>
export type DemoSettlementFile = z.infer<typeof DemoSettlementFileSchema>
export type ReconciliationReportQuery = z.infer<typeof ReconciliationReportQuerySchema>
export type ReconciliationReportRow = z.infer<typeof ReconciliationReportRowSchema>
export type ReconciliationReport = z.infer<typeof ReconciliationReportSchema>
