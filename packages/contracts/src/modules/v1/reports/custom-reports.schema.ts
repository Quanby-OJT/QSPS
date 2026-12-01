import { z } from "zod"

const id = z.number().int().positive()
const field = z
	.string()
	.max(48)
	.regex(/^[a-z][a-zA-Z0-9-]*$/)
const cell = z.union([z.string(), z.number(), z.boolean(), z.null()])
const date = z.iso.date().refine(value => value >= "1900-01-01" && value <= "9998-12-31")

export const CustomReportDefinitionSchema = z
	.object({
		columns: z.array(field).min(1).max(10),
		filters: z
			.array(
				z.object({
					field,
					operator: z.enum(["equals", "contains", "atLeast", "atMost"]),
					value: z.string().trim().min(1).max(200),
				})
			)
			.max(10),
		groupBy: z.array(field).max(3),
		measures: z
			.array(
				z.discriminatedUnion("operation", [
					z.object({ operation: z.literal("count") }),
					z.object({ operation: z.literal("sum"), field }),
				])
			)
			.max(4),
	})
	.superRefine((value, context) => {
		const measureKeys = value.measures.map(item =>
			item.operation === "count" ? "count" : item.field
		)
		if (
			new Set(value.columns).size !== value.columns.length ||
			new Set(value.groupBy).size !== value.groupBy.length ||
			new Set(measureKeys).size !== measureKeys.length
		) {
			context.addIssue({ code: "custom", message: "Choose each column, group, or measure once." })
		}
		if (value.groupBy.some(key => !value.columns.includes(key))) {
			context.addIssue({ code: "custom", message: "Group by a selected column." })
		}
		if (value.groupBy.length && !value.measures.length) {
			context.addIssue({ code: "custom", message: "Choose a count or sum for grouped results." })
		}
	})

const period = {
	dateFrom: date,
	dateTo: date,
}
const page = id.max(100_000).default(1)
const rangeValid = (input: { dateFrom: string; dateTo: string }) => input.dateFrom <= input.dateTo
const rangeMessage = { path: ["dateTo"], message: "End date must be on or after the start date." }

export const CustomReportPreviewSchema = z
	.object({
		...period,
		categoryId: id,
		definition: CustomReportDefinitionSchema,
		page,
	})
	.refine(rangeValid, rangeMessage)
export const CustomReportRunSchema = z
	.object({
		...period,
		reportId: id,
		page,
	})
	.refine(rangeValid, rangeMessage)
export const CustomReportExportSchema = z
	.object({
		...period,
		reportId: id,
		format: z.enum(["csv", "xlsx", "pdf"]),
	})
	.refine(rangeValid, rangeMessage)
export const CustomReportSaveSchema = z.object({
	name: z.string().trim().min(1).max(100),
	categoryId: id,
	sharedRoleId: id.nullable(),
	definition: CustomReportDefinitionSchema,
})
export const CustomReportFieldSchema = z.object({
	key: field,
	label: z.string(),
	source: z.enum([
		"Booking",
		"Client profile",
		"Questionnaire",
		"Step result",
		"Payment",
		"Document",
	]),
	kind: z.enum(["text", "number", "boolean", "date"]),
	groupable: z.boolean(),
})
export const CustomReportCatalogSchema = z.object({
	categories: z.array(z.object({ id, name: z.string() })),
	roles: z.array(z.object({ id, name: z.string() })),
})
export const CustomReportSummarySchema = z.object({
	id,
	name: z.string(),
	categoryId: id,
	sharedRoleId: id.nullable(),
	sharedRoleName: z.string().nullable(),
	isStarter: z.boolean(),
})
export const CustomReportResultSchema = z.object({
	columns: z.array(z.string()),
	rows: z.array(z.array(cell)),
	page: id,
	pageSize: id,
	hasMore: z.boolean(),
})

export const CUSTOM_REPORT_STARTER: CustomReportDefinition = {
	columns: [
		"reference",
		"bookedAt",
		"location",
		"service",
		"itemStatus",
		"itemFee",
		"paymentChannel",
		"receipt",
	],
	filters: [],
	groupBy: [],
	measures: [],
}

export type CustomReportDefinition = z.infer<typeof CustomReportDefinitionSchema>
export type CustomReportField = z.infer<typeof CustomReportFieldSchema>
export type CustomReportSummary = z.infer<typeof CustomReportSummarySchema>
export type CustomReportResult = z.infer<typeof CustomReportResultSchema>
export type CustomReportPreview = z.infer<typeof CustomReportPreviewSchema>
export type CustomReportRun = z.infer<typeof CustomReportRunSchema>
export type CustomReportSave = z.infer<typeof CustomReportSaveSchema>
export type CustomReportExport = z.infer<typeof CustomReportExportSchema>
export type CustomReportCatalog = z.infer<typeof CustomReportCatalogSchema>
