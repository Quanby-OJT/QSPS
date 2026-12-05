import { z } from "zod"

/**
 * RON-244 (TOR R173): retrieval of archived notifications and payment events.
 * The nightly retention job (OPS-4) moves old rows into checksummed archive
 * files; these schemas describe searching and exporting them. Archived audit
 * entries have their own search on the audit log (`rbac.audit.archived`).
 */
export const ARCHIVE_RETRIEVAL_CLASSES = ["notifications", "payment_events"] as const
export const ArchiveRetrievalClassSchema = z.enum(ARCHIVE_RETRIEVAL_CLASSES)

/** Most matches returned in one search or export; narrow the dates for older ones. */
export const MAX_ARCHIVE_RETRIEVAL_RESULTS = 500

const ArchiveDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

/**
 * Filters for one archive class. `from` and `to` are Manila dates, both
 * included. `reference` matches part of an id, user, booking or payment
 * reference, provider event id, template or anything in the stored payload.
 */
export const ArchiveSearchRequestSchema = z.object({
	from: ArchiveDateSchema.optional(),
	to: ArchiveDateSchema.optional(),
	reference: z.string().trim().min(1).max(200).optional(),
})

export const ArchiveExportRequestSchema = ArchiveSearchRequestSchema.extend({
	dataClass: ArchiveRetrievalClassSchema,
})

/** One notification as the archive holds it. */
export const ArchivedNotificationSchema = z.object({
	id: z.number().int(),
	userId: z.string(),
	channel: z.string(),
	template: z.string(),
	status: z.string(),
	attempts: z.number().int(),
	dedupeKey: z.string(),
	payload: z.record(z.string(), z.unknown()),
	createdAt: dateField,
})

/** One payment provider event (webhook) as the archive holds it. */
export const ArchivedPaymentEventSchema = z.object({
	id: z.number().int(),
	paymentId: z.number().int().nullable(),
	providerCode: z.string(),
	providerEventId: z.string(),
	signatureValid: z.boolean(),
	processedAt: dateField.nullable(),
	payload: z.unknown(),
	createdAt: dateField,
})

const retrievalMeta = {
	/** True when more matched than one search returns; narrow the dates. */
	truncated: z.boolean(),
	/** Archive files that were missing or did not match their checksum. */
	unreadableFiles: z.number().int().nonnegative(),
}

export const ArchivedNotificationsResponseSchema = z.object({
	entries: z.array(ArchivedNotificationSchema),
	...retrievalMeta,
})

export const ArchivedPaymentEventsResponseSchema = z.object({
	entries: z.array(ArchivedPaymentEventSchema),
	...retrievalMeta,
})

export const ArchiveExportResponseSchema = z.object({
	fileName: z.string(),
	mimeType: z.string(),
	contentBase64: z.string(),
	rowCount: z.number().int().nonnegative(),
	truncated: z.boolean(),
	unreadableFiles: z.number().int().nonnegative(),
})

export type ArchiveRetrievalClass = z.infer<typeof ArchiveRetrievalClassSchema>
export type ArchiveSearchRequest = z.infer<typeof ArchiveSearchRequestSchema>
export type ArchiveExportRequest = z.infer<typeof ArchiveExportRequestSchema>
export type ArchivedNotification = z.infer<typeof ArchivedNotificationSchema>
export type ArchivedPaymentEvent = z.infer<typeof ArchivedPaymentEventSchema>
export type ArchivedNotificationsResponse = z.infer<typeof ArchivedNotificationsResponseSchema>
export type ArchivedPaymentEventsResponse = z.infer<typeof ArchivedPaymentEventsResponseSchema>
export type ArchiveExportResponse = z.infer<typeof ArchiveExportResponseSchema>
