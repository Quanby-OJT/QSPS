import { z } from "zod"

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

/** MIG-1: what a staging file can hold. MIG-2 to MIG-4 add users, bookings and documents. */
export const IMPORT_ENTITIES = [
	"locations",
	"services",
	"users",
	"code_mappings",
	"bookings",
	"payments",
	"documents",
] as const
export const ImportEntitySchema = z.enum(IMPORT_ENTITIES)

/** Largest staging file accepted, in bytes (5 MB). */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024
/** Most records one staging file may hold. */
export const IMPORT_MAX_ROWS = 5000
/** Rows per page on the batch screen. */
export const IMPORT_ROWS_PAGE_SIZE = 50

export const ImportBatchStatusSchema = z.enum(["validated", "committing", "committed", "failed"])
export const ImportRowStatusSchema = z.enum([
	"valid",
	"invalid",
	"duplicate",
	"review",
	"imported",
	"skipped",
])

export const ImportBatchSchema = z.object({
	id: z.number().int().positive(),
	entity: ImportEntitySchema,
	mode: z.enum(["dry-run", "commit"]),
	status: ImportBatchStatusSchema,
	fileName: z.string(),
	fileFormat: z.enum(["csv", "jsonl"]),
	/** sha256 (hex) of the uploaded file. */
	sourceChecksum: z.string(),
	sourceCount: z.number().int().min(0),
	validCount: z.number().int().min(0),
	invalidCount: z.number().int().min(0),
	duplicateCount: z.number().int().min(0),
	/** MIG-2: rows held for a manual decision. */
	reviewCount: z.number().int().min(0),
	importedCount: z.number().int().min(0),
	skippedCount: z.number().int().min(0),
	/** sha256 (hex) over the imported and skipped rows, in row order; null until committed. */
	importedChecksum: z.string().nullable(),
	error: z.string().nullable(),
	createdByEmail: z.string().nullable(),
	createdAt: dateField,
	updatedAt: dateField,
	committedAt: dateField.nullable(),
})

export const ImportRowSchema = z.object({
	id: z.number().int().positive(),
	rowNumber: z.number().int().positive(),
	legacyId: z.string().nullable(),
	raw: z.record(z.string(), z.unknown()),
	status: ImportRowStatusSchema,
	error: z.string().nullable(),
	targetId: z.string().nullable(),
})

/** Multipart upload: the entity and the CSV or JSON Lines file. */
export const CreateImportBatchSchema = z.object({
	entity: ImportEntitySchema,
	file: z.file(),
})

export const ImportBatchIdParamSchema = z.object({ id: z.coerce.number().int().positive() })

export const ListImportRowsRequestSchema = ImportBatchIdParamSchema.extend({
	status: ImportRowStatusSchema.optional(),
	page: z.coerce.number().int().min(1).optional(),
})

export const ImportRowsPageSchema = z.object({
	rows: z.array(ImportRowSchema),
	total: z.number().int().min(0),
	page: z.number().int().min(1),
	pageSize: z.number().int().positive(),
})

export type ImportEntity = z.infer<typeof ImportEntitySchema>
export type ImportBatchStatus = z.infer<typeof ImportBatchStatusSchema>
export type ImportRowStatus = z.infer<typeof ImportRowStatusSchema>
export type ImportBatch = z.infer<typeof ImportBatchSchema>
export type ImportRow = z.infer<typeof ImportRowSchema>
export type ImportRowsPage = z.infer<typeof ImportRowsPageSchema>
export type ListImportRowsRequest = z.infer<typeof ListImportRowsRequestSchema>
