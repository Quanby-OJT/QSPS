import { Inject, Injectable } from "@nestjs/common"
import { and, desc, eq, gte, lt, type SQL } from "drizzle-orm"

import {
	MAX_ARCHIVE_RETRIEVAL_RESULTS,
	type ArchivedNotification,
	type ArchivedNotificationsResponse,
	type ArchivedPaymentEvent,
	type ArchivedPaymentEventsResponse,
	type ArchiveExportRequest,
	type ArchiveExportResponse,
	type ArchiveRetrievalClass,
	type ArchiveSearchRequest,
} from "@repo/contracts"
import { archiveBatches } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { ExportService } from "@/common/export/export.service"
import { FILE_STORAGE, type FileStorage } from "@/common/storage/file-storage"

import {
	archiveFiltersForRecord,
	archiveSearchRange,
	matchesNotification,
	matchesPaymentEvent,
	toArchivedNotification,
	toArchivedPaymentEvent,
	type ArchivedNotificationRow,
	type ArchivedPaymentEventRow,
} from "./archive-retrieval-rules"
import { decodeArchive, sha256Hex } from "./archive-rules"
import { MAX_ARCHIVE_FILES_PER_SEARCH } from "./audit-archive.service"

const AUDIT_DOMAIN_ARCHIVE = "archive"

const MANILA_TIME = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "medium",
})

export interface Found<T> {
	entries: T[]
	truncated: boolean
	unreadableFiles: number
}

/** Keep the newest matches, at most MAX_ARCHIVE_RETRIEVAL_RESULTS; more means truncated. */
export function capMatches<T>(found: Found<T>, matches: (entry: T) => boolean): Found<T> {
	const matching = found.entries.filter(matches)
	return {
		entries: matching.slice(0, MAX_ARCHIVE_RETRIEVAL_RESULTS),
		truncated: found.truncated || matching.length > MAX_ARCHIVE_RETRIEVAL_RESULTS,
		unreadableFiles: found.unreadableFiles,
	}
}

function jsonCell(value: unknown): string {
	return value === null || value === undefined ? "" : JSON.stringify(value)
}

/**
 * RON-244 (TOR R173): find, view and export archived notifications and
 * payment events, the way `AuditArchiveService` does for audit entries.
 * Reads only the files whose range overlaps the dates, newest first, each
 * checked against its stored checksum; a missing or altered file is counted,
 * never used. Every search and export writes an audit entry.
 */
@Injectable()
export class ArchiveRetrievalService {
	constructor(
		@Inject(FILE_STORAGE) private readonly storage: FileStorage,
		private readonly auditService: AuditService,
		private readonly exportService: ExportService
	) {}

	async searchNotifications(
		filter: ArchiveSearchRequest,
		actorId: string | null
	): Promise<ArchivedNotificationsResponse> {
		const found = await this.findNotifications(filter)
		await this.recordRetrieval("archive.search", "notifications", filter, found, actorId)
		return found
	}

	async searchPaymentEvents(
		filter: ArchiveSearchRequest,
		actorId: string | null
	): Promise<ArchivedPaymentEventsResponse> {
		const found = await this.findPaymentEvents(filter)
		await this.recordRetrieval("archive.search", "payment_events", filter, found, actorId)
		return found
	}

	async exportCsv(
		request: ArchiveExportRequest,
		actorId: string | null
	): Promise<ArchiveExportResponse> {
		const { dataClass, ...filter } = request
		const stamp = new Date().toISOString().slice(0, 10)
		const fileBaseName = `qsps-archived-${dataClass.replace("_", "-")}-${stamp}`

		let exported: { fileName: string; mimeType: string; buffer: Buffer }
		let found: Found<unknown>
		if (dataClass === "notifications") {
			const result = await this.findNotifications(filter)
			found = result
			exported = await this.exportService.exportTable({
				format: "csv",
				fileBaseName,
				title: "QSPS archived notifications",
				columns: [
					{ key: "id", header: "ID" },
					{ key: "createdAt", header: "Queued (Manila)" },
					{ key: "userId", header: "User ID" },
					{ key: "channel", header: "Channel" },
					{ key: "template", header: "Template" },
					{ key: "status", header: "Status" },
					{ key: "attempts", header: "Attempts" },
					{ key: "dedupeKey", header: "Dedupe key" },
					{ key: "payload", header: "Payload" },
				],
				rows: result.entries.map(entry => ({
					...entry,
					createdAt: MANILA_TIME.format(entry.createdAt),
					payload: jsonCell(entry.payload),
				})),
			})
		} else {
			const result = await this.findPaymentEvents(filter)
			found = result
			exported = await this.exportService.exportTable({
				format: "csv",
				fileBaseName,
				title: "QSPS archived payment events",
				columns: [
					{ key: "id", header: "ID" },
					{ key: "createdAt", header: "Received (Manila)" },
					{ key: "providerCode", header: "Provider" },
					{ key: "providerEventId", header: "Provider event ID" },
					{ key: "paymentId", header: "Payment ID" },
					{ key: "signatureValid", header: "Signature valid" },
					{ key: "processedAt", header: "Processed (Manila)" },
					{ key: "payload", header: "Payload" },
				],
				rows: result.entries.map(entry => ({
					...entry,
					paymentId: entry.paymentId ?? "",
					signatureValid: entry.signatureValid ? "Yes" : "No",
					createdAt: MANILA_TIME.format(entry.createdAt),
					processedAt: entry.processedAt ? MANILA_TIME.format(entry.processedAt) : "",
					payload: jsonCell(entry.payload),
				})),
			})
		}

		await this.recordRetrieval("archive.export", dataClass, filter, found, actorId)
		return {
			fileName: exported.fileName,
			mimeType: exported.mimeType,
			contentBase64: exported.buffer.toString("base64"),
			rowCount: found.entries.length,
			truncated: found.truncated,
			unreadableFiles: found.unreadableFiles,
		}
	}

	private findNotifications(filter: ArchiveSearchRequest): Promise<Found<ArchivedNotification>> {
		return this.find("notifications", filter, row =>
			toArchivedNotification(row as ArchivedNotificationRow)
		).then(found => capMatches(found, entry => matchesNotification(entry, filter)))
	}

	private findPaymentEvents(filter: ArchiveSearchRequest): Promise<Found<ArchivedPaymentEvent>> {
		return this.find("payment_events", filter, row =>
			toArchivedPaymentEvent(row as ArchivedPaymentEventRow)
		).then(found => capMatches(found, entry => matchesPaymentEvent(entry, filter)))
	}

	/** Every row of the overlapping files, newest first, converted (filtered by the caller). */
	private async find<T>(
		dataClass: ArchiveRetrievalClass,
		filter: ArchiveSearchRequest,
		convert: (row: unknown) => T
	): Promise<Found<T>> {
		const { from, toExclusive } = archiveSearchRange(filter)
		const conditions: SQL[] = [eq(archiveBatches.dataClass, dataClass)]
		if (from) conditions.push(gte(archiveBatches.rangeTo, from))
		if (toExclusive) conditions.push(lt(archiveBatches.rangeFrom, toExclusive))

		const batches = await db
			.select()
			.from(archiveBatches)
			.where(and(...conditions))
			.orderBy(desc(archiveBatches.lastId))
			.limit(MAX_ARCHIVE_FILES_PER_SEARCH + 1)

		const truncated = batches.length > MAX_ARCHIVE_FILES_PER_SEARCH
		let unreadableFiles = 0
		const entries: T[] = []
		for (const batch of batches.slice(0, MAX_ARCHIVE_FILES_PER_SEARCH)) {
			const bytes = await this.storage.read(batch.storageKey)
			if (!bytes || sha256Hex(bytes) !== batch.checksum) {
				unreadableFiles++
				continue
			}
			for (const row of decodeArchive(bytes).reverse()) entries.push(convert(row))
		}
		return { entries, truncated, unreadableFiles }
	}

	/** RON-244 AC3: every retrieval leaves an audit entry with its filters and result size. */
	private async recordRetrieval(
		action: "archive.search" | "archive.export",
		dataClass: ArchiveRetrievalClass,
		filter: ArchiveSearchRequest,
		found: Found<unknown>,
		actorId: string | null
	): Promise<void> {
		await this.auditService.record({
			domain: AUDIT_DOMAIN_ARCHIVE,
			action,
			actorId,
			targetType: dataClass,
			targetId: null,
			newValue: {
				filters: archiveFiltersForRecord(filter),
				rowCount: found.entries.length,
				truncated: found.truncated,
				unreadableFiles: found.unreadableFiles,
			},
		})
	}
}
