import { z } from "zod"

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

/** MIG-6: how long a ready archive can be downloaded, in days. */
export const TURNOVER_LINK_DAYS = 7

export const TurnoverExportStatusSchema = z.enum([
	"queued",
	"running",
	"ready",
	"failed",
	"expired",
])

export const TurnoverManifestFileSchema = z.object({
	path: z.string(),
	sizeBytes: z.number().int().min(0),
	sha256: z.string(),
})

/** RON-245: the parts of a turnover (TOR X, XVII, XXII.12). */
export const TurnoverComponentNameSchema = z.enum([
	"database",
	"openapi",
	"config",
	"storedFiles",
	"source",
	"docs",
])

/** included: complete; partial: some of it is missing (see note); missing: not in this archive. */
export const TurnoverComponentStatusSchema = z.enum(["included", "partial", "missing"])

export const TurnoverComponentSchema = z.object({
	name: TurnoverComponentNameSchema,
	status: TurnoverComponentStatusSchema,
	fileCount: z.number().int().min(0),
	sizeBytes: z.number().int().min(0),
	/** Why a part is partial or missing, and what to do; or a short description. */
	note: z.string().nullable(),
})

/**
 * What the archive holds. manifest.json in the archive lists every file; in
 * the API, stored files (files/...) are only counted, under components.
 */
export const TurnoverManifestSchema = z.object({
	formatVersion: z.number().int(),
	createdAt: z.string(),
	files: z.array(TurnoverManifestFileSchema),
	tables: z.array(z.object({ name: z.string(), rows: z.number().int().min(0) })),
	/** Format 2 and later (RON-245); absent on older exports. */
	components: z.array(TurnoverComponentSchema).optional(),
})

export const TurnoverExportSchema = z.object({
	id: z.number().int().positive(),
	status: TurnoverExportStatusSchema,
	requestedByEmail: z.string().nullable(),
	sizeBytes: z.number().int().nullable(),
	/** sha256 (hex) of the encrypted file. */
	checksum: z.string().nullable(),
	manifest: TurnoverManifestSchema.nullable(),
	error: z.string().nullable(),
	expiresAt: dateField.nullable(),
	downloadCount: z.number().int().min(0),
	lastDownloadedAt: dateField.nullable(),
	createdAt: dateField,
	completedAt: dateField.nullable(),
	/** True for the requester while the archive is ready and not expired. */
	canDownload: z.boolean(),
})

export const TurnoverExportListSchema = z.object({
	/** Whether TURNOVER_EXPORT_KEY, BOQ's key, is set on the server. */
	keyConfigured: z.boolean(),
	exports: z.array(TurnoverExportSchema),
})

export type TurnoverExportStatus = z.infer<typeof TurnoverExportStatusSchema>
export type TurnoverComponentName = z.infer<typeof TurnoverComponentNameSchema>
export type TurnoverComponentStatus = z.infer<typeof TurnoverComponentStatusSchema>
export type TurnoverComponent = z.infer<typeof TurnoverComponentSchema>
export type TurnoverManifestFile = z.infer<typeof TurnoverManifestFileSchema>
export type TurnoverManifest = z.infer<typeof TurnoverManifestSchema>
export type TurnoverExport = z.infer<typeof TurnoverExportSchema>
export type TurnoverExportList = z.infer<typeof TurnoverExportListSchema>
