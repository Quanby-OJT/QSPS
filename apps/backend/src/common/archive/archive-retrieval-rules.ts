import type {
	ArchivedNotification,
	ArchivedPaymentEvent,
	ArchiveSearchRequest,
} from "@repo/contracts"

/**
 * RON-244: one notifications row as an archive file holds it (OPS-4 writes
 * `db.select()` rows as JSON, so keys are camelCase and dates ISO text).
 */
export interface ArchivedNotificationRow {
	id: number
	userId: string
	channel: string
	template: string
	payload: Record<string, unknown> | null
	status: string
	attempts: number
	dedupeKey: string
	createdAt: string
}

/** RON-244: one payment_events row as an archive file holds it. */
export interface ArchivedPaymentEventRow {
	id: number
	paymentId: number | null
	providerCode: string
	providerEventId: string
	payload: unknown
	signatureValid: boolean
	processedAt: string | null
	createdAt: string
}

export function toArchivedNotification(row: ArchivedNotificationRow): ArchivedNotification {
	return {
		id: row.id,
		userId: row.userId,
		channel: row.channel,
		template: row.template,
		status: row.status,
		attempts: row.attempts,
		dedupeKey: row.dedupeKey,
		payload: row.payload ?? {},
		createdAt: new Date(row.createdAt),
	}
}

export function toArchivedPaymentEvent(row: ArchivedPaymentEventRow): ArchivedPaymentEvent {
	return {
		id: row.id,
		paymentId: row.paymentId,
		providerCode: row.providerCode,
		providerEventId: row.providerEventId,
		signatureValid: row.signatureValid,
		processedAt: row.processedAt ? new Date(row.processedAt) : null,
		payload: row.payload ?? null,
		createdAt: new Date(row.createdAt),
	}
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Manila is UTC+8 all year, as in the audit log search (ADM-3). */
function manilaDayStart(date: string): Date {
	return new Date(`${date}T00:00:00+08:00`)
}

/** The instants the filter's Manila dates cover: from (included) and the start of the day after `to`. */
export function archiveSearchRange(filter: ArchiveSearchRequest): {
	from: Date | null
	toExclusive: Date | null
} {
	return {
		from: filter.from ? manilaDayStart(filter.from) : null,
		toExclusive: filter.to ? new Date(manilaDayStart(filter.to).getTime() + DAY_MS) : null,
	}
}

function inRange(createdAt: Date, filter: ArchiveSearchRequest): boolean {
	const { from, toExclusive } = archiveSearchRange(filter)
	const at = createdAt.getTime()
	if (from && at < from.getTime()) return false
	if (toExclusive && at >= toExclusive.getTime()) return false
	return true
}

/** Case-insensitive "contains" over the given values; no reference matches everything. */
function mentions(reference: string | undefined, values: readonly unknown[]): boolean {
	if (!reference) return true
	const needle = reference.toLowerCase()
	return values.some(value => {
		if (value === null || value === undefined) return false
		const text = typeof value === "string" ? value : JSON.stringify(value)
		return text.toLowerCase().includes(needle)
	})
}

export function matchesNotification(
	entry: ArchivedNotification,
	filter: ArchiveSearchRequest
): boolean {
	return (
		inRange(entry.createdAt, filter) &&
		mentions(filter.reference, [
			String(entry.id),
			entry.userId,
			entry.template,
			entry.dedupeKey,
			entry.payload,
		])
	)
}

export function matchesPaymentEvent(
	entry: ArchivedPaymentEvent,
	filter: ArchiveSearchRequest
): boolean {
	return (
		inRange(entry.createdAt, filter) &&
		mentions(filter.reference, [
			String(entry.id),
			entry.paymentId === null ? null : String(entry.paymentId),
			entry.providerCode,
			entry.providerEventId,
			entry.payload,
		])
	)
}

/** The filters as stored in the retrieval's audit entry. */
export function archiveFiltersForRecord(filter: ArchiveSearchRequest): Record<string, string> {
	return Object.fromEntries(
		Object.entries(filter).filter((pair): pair is [string, string] => typeof pair[1] === "string")
	)
}
