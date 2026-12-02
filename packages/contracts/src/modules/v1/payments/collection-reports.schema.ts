import { z } from "zod"

import { ReferenceNumberSchema } from "../bookings/bookings.schema.js"
import { TenderTypeSchema } from "./cashier.schema.js"

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

const nullableDateField = z
	.union([z.date(), z.string(), z.null()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

/** A real calendar date, YYYY-MM-DD (a Manila business date). */
export const CollectionDateSchema = z
	.string()
	.trim()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date (YYYY-MM-DD)")
	.refine(value => {
		const date = new Date(`${value}T00:00:00Z`)
		return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
	}, "Enter a real date")

/**
 * Collection Reports (PAY-10, TOR VIII.1-3, PRD A5). A collecting officer
 * closes a day of their onsite collections at one Location: the receipts are
 * listed in sequence with totals by tender, and those Payments are locked
 * into the report. Deposits are then recorded against it, each with a photo
 * of the bank slip, and someone else with `payments.deposits:verify`
 * verifies it. `closed → verified`; a day not closed yet is "open".
 */
export const COLLECTION_REPORT_STATUSES = ["closed", "verified"] as const
export const CollectionReportStatusSchema = z.enum(COLLECTION_REPORT_STATUSES)

/** Totals by tender, in centavos. */
export const CollectionTotalsSchema = z.object({
	receiptCount: z.number().int().min(0),
	cashCentavos: z.number().int(),
	cardCentavos: z.number().int(),
	checkCentavos: z.number().int(),
	totalCentavos: z.number().int(),
})

/** A day of onsite collections not closed yet. */
export const OpenCollectionDaySchema = CollectionTotalsSchema.extend({
	collectorId: z.string(),
	collectorName: z.string(),
	locationId: z.number().int().positive(),
	locationName: z.string(),
	businessDate: CollectionDateSchema,
	/** Still open after the next working day (TOR: collections are reported daily). */
	overdue: z.boolean(),
})

export const OpenCollectionDayListSchema = z.object({ days: z.array(OpenCollectionDaySchema) })

export const CollectionReportSummarySchema = CollectionTotalsSchema.extend({
	id: z.number().int().positive(),
	collectorId: z.string(),
	collectorName: z.string(),
	locationId: z.number().int().positive(),
	locationName: z.string(),
	businessDate: CollectionDateSchema,
	status: CollectionReportStatusSchema,
	closedAt: dateField,
	depositedCentavos: z.number().int(),
	/** Collected minus deposited: positive is money not deposited yet. */
	undepositedCentavos: z.number().int(),
	verifiedByName: z.string().nullable(),
	verifiedAt: nullableDateField,
})

export const CollectionReceiptSchema = z.object({
	paymentId: z.number().int().positive(),
	receiptNumber: z.string(),
	referenceNumber: ReferenceNumberSchema,
	clientName: z.string(),
	tenderType: TenderTypeSchema,
	amountCentavos: z.number().int().min(0),
	issuedAt: dateField,
	/** `refunded` when the collection was later refunded (PAY-7); it still counts as collected that day. */
	paymentStatus: z.string(),
})

export const DepositSchema = z.object({
	id: z.number().int().positive(),
	bank: z.string(),
	depositedOn: CollectionDateSchema,
	reference: z.string(),
	amountCentavos: z.number().int().positive(),
	recordedByName: z.string(),
	createdAt: dateField,
})

export const CollectionReportDetailSchema = CollectionReportSummarySchema.extend({
	receipts: z.array(CollectionReceiptSchema),
	deposits: z.array(DepositSchema),
	/** True when the signed-in user is the collector: they may not verify it. */
	collectedByYou: z.boolean(),
})

export const CollectionReportListSchema = z.object({
	reports: z.array(CollectionReportSummarySchema),
})

/** The supervisor's view: closed reports and the days still open. */
export const CollectionOverviewSchema = z.object({
	reports: z.array(CollectionReportSummarySchema),
	openDays: z.array(OpenCollectionDaySchema),
})

export const CloseCollectionDaySchema = z.object({
	businessDate: CollectionDateSchema,
	locationId: z.number().int().positive(),
})

/** A deposit slip photo or scan, sent as multipart form data: JPG, PNG or PDF up to 5 MB. */
export const UploadDepositSlipSchema = z.object({ file: z.file() })

export const DEPOSIT_SLIP_KEY_PATTERN =
	/^deposit-slips\/[A-Za-z0-9_-]{1,64}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$/

export const DepositSlipUploadSchema = z.object({
	slipKey: z.string(),
	contentType: z.string(),
	sizeBytes: z.number().int().positive(),
})

export const RecordDepositSchema = z.object({
	id: z.coerce.number().int().positive(),
	bank: z.string().trim().min(2, "Enter the bank").max(100),
	depositedOn: CollectionDateSchema,
	reference: z.string().trim().min(1, "Enter the reference on the slip").max(100),
	amountCentavos: z.number().int().positive("Enter the amount deposited"),
	slipKey: z.string().regex(DEPOSIT_SLIP_KEY_PATTERN, "Attach the photo of the deposit slip"),
})

export const CollectionReportIdSchema = z.object({ id: z.coerce.number().int().positive() })

export const ListCollectionReportsSchema = z.object({
	status: CollectionReportStatusSchema.optional(),
})

/** Report of Collections and Deposits download: PDF or Excel. */
export const CollectionReportExportSchema = z.object({
	format: z.enum(["pdf", "xlsx"]).default("pdf"),
})

export type CollectionReportStatus = z.infer<typeof CollectionReportStatusSchema>
export type CollectionTotals = z.infer<typeof CollectionTotalsSchema>
export type OpenCollectionDay = z.infer<typeof OpenCollectionDaySchema>
export type OpenCollectionDayList = z.infer<typeof OpenCollectionDayListSchema>
export type CollectionReportSummary = z.infer<typeof CollectionReportSummarySchema>
export type CollectionReceipt = z.infer<typeof CollectionReceiptSchema>
export type Deposit = z.infer<typeof DepositSchema>
export type CollectionReportDetail = z.infer<typeof CollectionReportDetailSchema>
export type CollectionReportList = z.infer<typeof CollectionReportListSchema>
export type CollectionOverview = z.infer<typeof CollectionOverviewSchema>
export type CloseCollectionDayInput = z.infer<typeof CloseCollectionDaySchema>
export type DepositSlipUpload = z.infer<typeof DepositSlipUploadSchema>
export type RecordDepositInput = z.infer<typeof RecordDepositSchema>
export type ListCollectionReportsInput = z.infer<typeof ListCollectionReportsSchema>
export type CollectionReportExportInput = z.infer<typeof CollectionReportExportSchema>
