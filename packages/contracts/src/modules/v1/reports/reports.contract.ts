import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CustomReportCatalogSchema,
	CustomReportExportSchema,
	CustomReportFieldSchema,
	CustomReportPreviewSchema,
	CustomReportResultSchema,
	CustomReportRunSchema,
	CustomReportSaveSchema,
	CustomReportSummarySchema,
} from "./custom-reports.schema.js"
import {
	SalesReportQuerySchema,
	SalesReportSchema,
	SimulatedFilterSchema,
} from "./sales-report.schema.js"

const ReportPeriodSchema = z.enum(["day", "week", "month", "year"])

const ReportDateSchema = z.string().refine(value => {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
	if (!match) return false

	const year = Number(match[1])
	const month = Number(match[2])
	const day = Number(match[3])

	if (year < 1900 || year > 9998) return false

	const date = new Date(Date.UTC(year, month - 1, day))
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	)
}, "Enter a valid date in YYYY-MM-DD format")

const ReportQuerySchema = z.object({
	period: ReportPeriodSchema,
	date: ReportDateSchema,
})

const ReportTotalsSchema = z.object({
	applicants: z.number().int().nonnegative(),
	collectionsCentavos: z.number().int().nonnegative(),
})

const ReportLocationSchema = ReportTotalsSchema.extend({
	locationId: z.number().int().positive(),
	locationName: z.string(),
})

const ReportCategorySchema = ReportTotalsSchema.extend({
	serviceCategoryId: z.number().int().positive(),
	serviceCategoryName: z.string(),
})

const DashboardReportSchema = z.object({
	period: ReportPeriodSchema,
	date: ReportDateSchema,
	start: z.string(),
	end: z.string(),
	total: ReportTotalsSchema,
	locations: z.array(ReportLocationSchema),
	serviceCategories: z.array(ReportCategorySchema),
})

const TransactionFiltersSchema = z.object({
	search: z.string().trim().min(1).max(200).optional(),
	dateFrom: ReportDateSchema.optional(),
	dateTo: ReportDateSchema.optional(),
	locationId: z.coerce.number().int().positive().optional(),
	serviceCategoryId: z.coerce.number().int().positive().optional(),
	status: z
		.enum([
			"pending_approval",
			"pending_payment",
			"paid",
			"completed",
			"cancelled",
			"rejected",
			"forfeited",
			"refund_requested",
			"refunded",
			"initiated",
			"pending",
			"succeeded",
			"failed",
			"expired",
		])
		.optional(),
	channel: z.string().trim().min(1).max(80).optional(),
	actor: z.string().trim().min(1).max(255).optional(),
	/** RON-290: leave out (or show only) bookings with a simulated (demo) payment. */
	simulated: SimulatedFilterSchema.optional(),
})
const ListTransactionsInputSchema = TransactionFiltersSchema.extend({
	page: z.coerce.number().int().min(1).default(1),
	pageSize: z.coerce.number().int().min(1).max(100).default(25),
})

const TransactionListRowSchema = z.object({
	bookingId: z.number().int().positive(),
	referenceNumber: z.string(),
	clientName: z.string(),
	clientEmail: z.string().nullable(),
	status: z.string(),
	kind: z.string(),
	source: z.string().optional(),
	totalCentavos: z.number().int().nonnegative(),
	createdAt: z.string(),
	serviceCount: z.number().int().nonnegative(),
	latestPaymentStatus: z.string().nullable(),
	latestChannel: z.string().nullable(),
	latestReceiptNumber: z.string().nullable(),
	/** RON-285: the latest payment's gateway transaction number. */
	latestTransactionNumber: z.string().nullable().default(null),
	/** RON-290: the latest payment is simulated (demo). */
	latestIsSimulated: z.boolean().default(false),
	/**
	 * RON-301: the Booking's last action, the newest entry of its audit timeline
	 * (the Booking's own creation when it has no audit event).
	 * Readable label, e.g. "Certificate issued".
	 */
	lastAction: z.string(),
	/** The audit action behind `lastAction`, e.g. "document.issue"; null for the creation fallback. */
	lastActionCode: z.string().nullable(),
	/** When the last action happened (ISO 8601, UTC). */
	lastActivityAt: z.string().nullable(),
	/** Who did the last action: their name, or "System" (hold expiry, gateway confirmation). */
	lastActor: z.string().nullable(),
	/** The actor's role names at that moment, e.g. "Cashier"; null for System. */
	lastActorRole: z.string().nullable(),
})

const ListTransactionsResponseSchema = z.object({
	page: z.number().int().positive(),
	pageSize: z.number().int().positive(),
	total: z.number().int().nonnegative(),
	rows: z.array(TransactionListRowSchema),
})

const TransactionIdSchema = z.object({
	id: z.coerce.number().int().positive(),
})

const TransactionDetailResponseSchema = z.object({
	booking: z.object({
		id: z.number().int().positive(),
		referenceNumber: z.string(),
		clientName: z.string(),
		clientEmail: z.string().nullable(),
		status: z.string(),
		kind: z.string(),
		source: z.string().optional(),
		totalCentavos: z.number().int().nonnegative(),
		createdAt: z.string(),
		updatedAt: z.string(),
	}),
	items: z.array(
		z.object({
			id: z.number().int().positive(),
			serviceName: z.string(),
			serviceCategoryName: z.string(),
			locationName: z.string(),
			startsAt: z.string(),
			endsAt: z.string(),
			status: z.string(),
			feeCentavos: z.number().int().nonnegative(),
		})
	),
	payments: z.array(
		z.object({
			id: z.number().int().positive(),
			status: z.string(),
			channelCode: z.string(),
			providerCode: z.string(),
			providerReference: z.string().nullable(),
			amountCentavos: z.number().int().nonnegative(),
			convenienceFeeCentavos: z.number().int().nonnegative(),
			needsReview: z.boolean(),
			/** RON-290: a simulated (demo) payment. */
			isSimulated: z.boolean().default(false),
			collectedBy: z.string().nullable(),
			tenderType: z.string().nullable(),
			createdAt: z.string(),
			receiptNumber: z.string().nullable(),
		})
	),
	documents: z.array(
		z.object({
			id: z.number().int().positive(),
			bookingItemId: z.number().int().positive().nullable(),
			documentType: z.string(),
			documentNumber: z.string(),
			issuingLocation: z.string(),
			status: z.string(),
			issuedAt: z.string(),
			validUntil: z.string().nullable(),
			source: z.string(),
		})
	),
	timeline: z.array(
		z.object({
			id: z.number().int().positive(),
			domain: z.string(),
			action: z.string(),
			outcome: z.string(),
			actorId: z.string().nullable(),
			/** RON-301: the actor's name, or "System"; the list's "By". */
			actorName: z.string().optional(),
			actorEmail: z.string().nullable(),
			actorRole: z.string().nullable(),
			/** RON-301: readable action, e.g. "Certificate issued"; the list's "Last action". */
			actionLabel: z.string().optional(),
			targetType: z.string().nullable(),
			targetId: z.string().nullable(),
			oldValue: z.unknown().nullable(),
			newValue: z.unknown().nullable(),
			reason: z.string().nullable(),
			createdAt: z.string(),
		})
	),
})

const ExportTransactionsInputSchema = TransactionFiltersSchema.extend({
	format: z.enum(["csv", "pdf"]),
})

const ExportTransactionsResponseSchema = z.object({
	fileName: z.string(),
	mimeType: z.string(),
	contentBase64: z.string(),
	rowCount: z.number().int().nonnegative(),
})

const StaffActivityFiltersSchema = ReportQuerySchema.extend({
	locationId: z.coerce.number().int().positive().optional(),
	serviceCategoryId: z.coerce.number().int().positive().optional(),
})

const StaffActivityDetailQuerySchema = StaffActivityFiltersSchema.extend({
	staffId: z.string().trim().min(1).max(255),
	before: z.coerce.number().int().positive().optional(),
})

const StaffActivityExportQuerySchema = StaffActivityFiltersSchema.extend({
	format: z.enum(["csv", "xlsx", "pdf"]),
})

const StaffActivitySummarySchema = z.object({
	rows: z.array(
		z.object({
			staffId: z.string(),
			staffName: z.string(),
			checkIns: z.number().int().nonnegative(),
			cleared: z.number().int().nonnegative(),
			returned: z.number().int().nonnegative(),
			rejected: z.number().int().nonnegative(),
			documents: z.number().int().nonnegative(),
			walkIns: z.number().int().nonnegative(),
			payments: z.number().int().nonnegative(),
			collectedCentavos: z.number().int().nonnegative(),
		})
	),
})

const StaffActivityDetailSchema = z.object({
	rows: z.array(
		z.object({
			auditId: z.number().int().positive(),
			action: z.string(),
			at: z.string(),
			referenceNumber: z.string(),
		})
	),
	nextBefore: z.number().int().positive().nullable(),
})

export type StaffActivityFilters = z.output<typeof StaffActivityFiltersSchema>
export type StaffActivityDetailQuery = z.output<typeof StaffActivityDetailQuerySchema>
export type StaffActivityExportQuery = z.output<typeof StaffActivityExportQuerySchema>
export type StaffActivitySummary = z.output<typeof StaffActivitySummarySchema>
export type StaffActivityDetail = z.output<typeof StaffActivityDetailSchema>

const OperationsReportQuerySchema = ReportQuerySchema.extend({
	kind: z.enum(["schedule", "vaccinations", "documents"]),
	locationId: z.coerce.number().int().positive().optional(),
	serviceCategoryId: z.coerce.number().int().positive().optional(),
	groupBy: z.enum(["slot", "day"]).default("slot"),
})

const OperationsReportExportSchema = OperationsReportQuerySchema.extend({
	format: z.enum(["csv", "xlsx", "pdf"]),
})

const OperationsReportSchema = z.object({
	title: z.string(),
	columns: z.array(z.string()),
	rows: z.array(z.array(z.union([z.string(), z.number()]))),
})

export type OperationsReportQuery = z.output<typeof OperationsReportQuerySchema>
export type OperationsReportExport = z.output<typeof OperationsReportExportSchema>
export type OperationsReport = z.output<typeof OperationsReportSchema>

export const DASHBOARD_COMPONENT_IDS = [
	"applicants",
	"collections",
	"bookings-by-status",
	"no-show-rate",
	"payment-channel-mix",
	"vaccinations-by-vaccine",
	"documents-by-type",
	"slot-utilisation",
	"pending-approvals",
] as const

const DashboardComponentSchema = z.enum(DASHBOARD_COMPONENT_IDS)
export type DashboardComponentId = z.output<typeof DashboardComponentSchema>

export const DEFAULT_DASHBOARD_COMPONENTS = [
	"applicants",
	"collections",
] as const satisfies readonly DashboardComponentId[]

export const DashboardComponentsSchema = z
	.array(DashboardComponentSchema)
	.max(DASHBOARD_COMPONENT_IDS.length)
	.refine(components => new Set(components).size === components.length, {
		message: "Each dashboard component can appear only once",
	})

const DashboardLayoutInputSchema = z.object({
	components: DashboardComponentsSchema,
})

const DashboardLayoutResponseSchema = DashboardLayoutInputSchema.extend({
	source: z.enum(["personal", "role", "built-in"]),
})

const DashboardRoleDefaultInputSchema = DashboardLayoutInputSchema.extend({
	roleId: z.number().int().positive(),
})

const DashboardRoleDefaultsResponseSchema = z.array(
	z.object({
		roleId: z.number().int().positive(),
		roleName: z.string(),
		components: DashboardComponentsSchema.nullable(),
	})
)

const DashboardWidgetQuerySchema = ReportQuerySchema.extend({
	components: z
		.string()
		.transform(value => (value === "" ? [] : value.split(",")))
		.pipe(DashboardComponentsSchema),
})

const DashboardWidgetResponseSchema = z.object({
	widgets: z.array(
		z.object({
			component: DashboardComponentSchema,
			points: z.array(
				z.object({
					label: z.string(),
					value: z.number().nonnegative(),
				})
			),
		})
	),
})

export type DashboardWidgetQuery = z.output<typeof DashboardWidgetQuerySchema>
export type DashboardWidgetResponse = z.output<typeof DashboardWidgetResponseSchema>

export const reportsContract = {
	customCatalog: oc
		.route({ method: "GET", path: "/reports/custom/catalog", tags: ["Reports"] })
		.output(CustomReportCatalogSchema),
	customFields: oc
		.route({ method: "GET", path: "/reports/custom/fields", tags: ["Reports"] })
		.input(z.object({ categoryId: z.coerce.number().int().positive() }))
		.output(z.array(CustomReportFieldSchema)),
	customList: oc
		.route({ method: "GET", path: "/reports/custom", tags: ["Reports"] })
		.output(z.array(CustomReportSummarySchema)),
	customPreview: oc
		.route({ method: "POST", path: "/reports/custom/preview", tags: ["Reports"] })
		.input(CustomReportPreviewSchema)
		.output(CustomReportResultSchema),
	customSave: oc
		.route({ method: "POST", path: "/reports/custom", tags: ["Reports"] })
		.input(CustomReportSaveSchema)
		.output(CustomReportSummarySchema),
	customRun: oc
		.route({ method: "POST", path: "/reports/custom/run", tags: ["Reports"] })
		.input(CustomReportRunSchema)
		.output(CustomReportResultSchema),
	customExport: oc
		.route({ method: "POST", path: "/reports/custom/export", tags: ["Reports"] })
		.input(CustomReportExportSchema)
		.output(z.object({ fileName: z.string(), mimeType: z.string(), contentBase64: z.string() })),
	sales: oc
		.route({ method: "GET", path: "/reports/sales", tags: ["Reports"] })
		.input(SalesReportQuerySchema)
		.output(SalesReportSchema),
	staffActivity: oc
		.route({
			method: "GET",
			path: "/reports/staff-activity",
			summary: "Summarize staff activity within the caller's scope",
			tags: ["Reports"],
		})
		.input(StaffActivityFiltersSchema)
		.output(StaffActivitySummarySchema),

	staffActivityDetail: oc
		.route({
			method: "GET",
			path: "/reports/staff-activity/detail",
			summary: "Read the audit-backed activity for one staff member",
			tags: ["Reports"],
		})
		.input(StaffActivityDetailQuerySchema)
		.output(StaffActivityDetailSchema),

	exportStaffActivity: oc
		.route({
			method: "GET",
			path: "/reports/staff-activity/export",
			summary: "Export the scoped staff activity summary",
			tags: ["Reports"],
		})
		.input(StaffActivityExportQuerySchema)
		.output(ExportTransactionsResponseSchema),

	operations: oc
		.route({
			method: "GET",
			path: "/reports/operations",
			summary: "Read an aggregate operations report",
			tags: ["Reports"],
		})
		.input(OperationsReportQuerySchema)
		.output(OperationsReportSchema),

	exportOperations: oc
		.route({
			method: "GET",
			path: "/reports/operations/export",
			summary: "Export an aggregate operations report",
			tags: ["Reports"],
		})
		.input(OperationsReportExportSchema)
		.output(ExportTransactionsResponseSchema),

	dashboard: oc
		.route({
			method: "GET",
			path: "/reports/dashboard",
			summary: "Read applicants and collections for a period",
			description:
				"Returns an Asia/Manila period report limited to the caller's Location and Service Category Scope.",
			tags: ["Reports"],
		})
		.input(ReportQuerySchema)
		.output(DashboardReportSchema),

	listTransactions: oc
		.route({
			method: "GET",
			path: "/reports/transactions",
			summary: "Search and filter Bookings and Payments",
			tags: ["Reports"],
		})
		.input(ListTransactionsInputSchema)
		.output(ListTransactionsResponseSchema),

	exportTransactions: oc
		.route({
			method: "GET",
			path: "/reports/transactions/export",
			summary: "Export filtered Bookings and Payments",
			tags: ["Reports"],
		})
		.input(ExportTransactionsInputSchema)
		.output(ExportTransactionsResponseSchema),

	transactionDetail: oc
		.route({
			method: "GET",
			path: "/reports/transactions/{id}",
			summary: "Read a Booking, its items, Payments, Documents and audit timeline",
			tags: ["Reports"],
		})
		.input(TransactionIdSchema)
		.output(TransactionDetailResponseSchema),

	dashboardLayout: oc
		.route({ method: "GET", path: "/reports/dashboard/layout", tags: ["Reports"] })
		.output(DashboardLayoutResponseSchema),

	saveDashboardLayout: oc
		.route({ method: "PUT", path: "/reports/dashboard/layout", tags: ["Reports"] })
		.input(DashboardLayoutInputSchema)
		.output(DashboardLayoutResponseSchema),

	dashboardRoleDefaults: oc
		.route({
			method: "GET",
			path: "/reports/dashboard/role-defaults",
			tags: ["Reports"],
		})
		.output(DashboardRoleDefaultsResponseSchema),

	saveDashboardRoleDefault: oc
		.route({
			method: "PUT",
			path: "/reports/dashboard/role-defaults",
			tags: ["Reports"],
		})
		.input(DashboardRoleDefaultInputSchema)
		.output(DashboardLayoutResponseSchema),

	dashboardWidgets: oc
		.route({
			method: "GET",
			path: "/reports/dashboard/widgets",
			summary: "Read dashboard widget figures for a period",
			tags: ["Reports"],
		})
		.input(DashboardWidgetQuerySchema)
		.output(DashboardWidgetResponseSchema),
}
