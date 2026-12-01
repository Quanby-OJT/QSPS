import { Injectable, Logger, type OnModuleInit } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm"

import {
	IMPORT_MAX_BYTES,
	IMPORT_MAX_ROWS,
	IMPORT_ROWS_PAGE_SIZE,
	type ImportBatch,
	type ImportEntity,
	type ImportRowsPage,
	type ImportRowStatus,
} from "@repo/contracts"
import {
	bookings,
	documents,
	importBatches,
	importRows,
	legacyCodeMappings,
	locations,
	payments,
	serviceCategories,
	services,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { ExportService, type ExportResult } from "@/common/export/export.service"
import { BookingService } from "@/modules/v1/bookings/bookings.service"
import { knownDocumentTypes } from "@/modules/v1/certificates/document-types/registry"
import { DocumentService } from "@/modules/v1/certificates/documents.service"
import { LocationsService } from "@/modules/v1/locations/locations.service"
import { PaymentService } from "@/modules/v1/payments/payments.service"
import { ServicesService } from "@/modules/v1/services/services.service"

import {
	classifyRecords,
	documentNumberKey,
	fileFormatOf,
	importedChecksum,
	LEGACY_PROVIDER_CODE,
	legacyPaymentAmount,
	mobileKeyOf,
	parseStagingFile,
	reconcilePaymentTotals,
	sha256Hex,
	totalsByManilaDay,
	validateRecord,
	withoutSecrets,
	type DbTx,
	type LegacyImportOutcome,
	type LegacyIndex,
	type LiveIndex,
	type ValidRecord,
} from "./import-rules"
import { LegacyCodeMappingsService } from "./legacy-code-mappings.service"
import { LegacyUserReviewError, LegacyUsersService } from "./legacy-users.service"

const AUDIT_DOMAIN_MIGRATION = "migration"
/** Valid rows written per transaction (Flow F step 3). */
const COMMIT_CHUNK = 200
/** Rows inserted per statement when a batch is stored. */
const INSERT_CHUNK = 500
const LIST_LIMIT = 50

type BatchRow = typeof importBatches.$inferSelect
type ReportLine = { section: string; item: string; value: string }

function toBatch(batch: BatchRow, email: string | null): ImportBatch {
	return {
		id: batch.id,
		entity: batch.entity,
		mode: batch.mode,
		status: batch.status,
		fileName: batch.fileName,
		fileFormat: batch.fileFormat,
		sourceChecksum: batch.sourceChecksum,
		sourceCount: batch.sourceCount,
		validCount: batch.validCount,
		invalidCount: batch.invalidCount,
		duplicateCount: batch.duplicateCount,
		reviewCount: batch.reviewCount,
		importedCount: batch.importedCount,
		skippedCount: batch.skippedCount,
		importedChecksum: batch.importedChecksum,
		error: batch.error,
		createdByEmail: email,
		createdAt: batch.createdAt,
		updatedAt: batch.updatedAt,
		committedAt: batch.committedAt,
	}
}

/**
 * MIG-1 legacy import (Flow F). A dry-run stores and validates every record and
 * touches no live table; commit writes the valid records through the owning
 * services in chunks, matched on legacy_id, so a re-run or a resume never
 * writes anything twice.
 */
@Injectable()
export class ImportService implements OnModuleInit {
	private readonly logger = new Logger(ImportService.name)

	constructor(
		private readonly auditService: AuditService,
		private readonly locationsService: LocationsService,
		private readonly servicesService: ServicesService,
		private readonly legacyUsersService: LegacyUsersService,
		private readonly legacyCodeMappingsService: LegacyCodeMappingsService,
		private readonly bookingService: BookingService,
		private readonly paymentService: PaymentService,
		private readonly exportService: ExportService,
		private readonly documentService: DocumentService
	) {}

	/** A batch still `committing` at start-up lost its job when the server stopped. */
	async onModuleInit(): Promise<void> {
		try {
			const stopped = await db
				.update(importBatches)
				.set({
					status: "failed",
					error: "The server stopped during the run. Resume to continue.",
					updatedAt: new Date(),
				})
				.where(eq(importBatches.status, "committing"))
				.returning({ id: importBatches.id })
			if (stopped.length > 0) {
				this.logger.warn(
					`Marked interrupted import batches as failed: ${stopped.map(b => b.id).join(", ")}`
				)
			}
		} catch (error) {
			this.logger.warn(`Could not check for interrupted import batches: ${String(error)}`)
		}
	}

	async list(): Promise<ImportBatch[]> {
		const rows = await db
			.select({ batch: importBatches, email: users.email })
			.from(importBatches)
			.leftJoin(users, eq(users.id, importBatches.createdBy))
			.orderBy(desc(importBatches.id))
			.limit(LIST_LIMIT)
		return rows.map(row => toBatch(row.batch, row.email))
	}

	async get(id: number): Promise<ImportBatch> {
		const [row] = await db
			.select({ batch: importBatches, email: users.email })
			.from(importBatches)
			.leftJoin(users, eq(users.id, importBatches.createdBy))
			.where(eq(importBatches.id, id))
		if (!row) throw new ORPCError("NOT_FOUND", { message: `Import batch ${id} was not found` })
		return toBatch(row.batch, row.email)
	}

	async rows(input: {
		id: number
		status?: ImportRowStatus
		page?: number
	}): Promise<ImportRowsPage> {
		await this.get(input.id)
		const page = input.page ?? 1
		const where: SQL | undefined = input.status
			? and(eq(importRows.batchId, input.id), eq(importRows.status, input.status))
			: eq(importRows.batchId, input.id)
		const [counted] = await db
			.select({ total: sql<number>`count(*)::int` })
			.from(importRows)
			.where(where)
		const rows = await db
			.select()
			.from(importRows)
			.where(where)
			.orderBy(asc(importRows.rowNumber))
			.limit(IMPORT_ROWS_PAGE_SIZE)
			.offset((page - 1) * IMPORT_ROWS_PAGE_SIZE)
		return {
			rows: rows.map(row => ({
				id: row.id,
				rowNumber: row.rowNumber,
				legacyId: row.legacyId,
				raw: row.raw,
				status: row.status,
				error: row.error,
				targetId: row.targetId,
			})),
			total: counted?.total ?? 0,
			page,
			pageSize: IMPORT_ROWS_PAGE_SIZE,
		}
	}

	/** Flow F steps 1-2: store every record of the file and validate it. */
	async create(entity: ImportEntity, file: File, actorId: string | null): Promise<ImportBatch> {
		const format = fileFormatOf(file.name)
		if (!format) throw new ORPCError("BAD_REQUEST", { message: "Upload a .csv or .jsonl file" })
		if (file.size === 0) throw new ORPCError("BAD_REQUEST", { message: "The file is empty" })
		if (file.size > IMPORT_MAX_BYTES) {
			throw new ORPCError("BAD_REQUEST", { message: "The file is larger than 5 MB" })
		}

		const bytes = new Uint8Array(await file.arrayBuffer())
		let text: string
		try {
			text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
		} catch {
			throw new ORPCError("BAD_REQUEST", { message: "The file is not UTF-8 text" })
		}

		const parsed = parseStagingFile(text, format)
		if (parsed.error) throw new ORPCError("BAD_REQUEST", { message: parsed.error })
		if (parsed.records.length === 0) {
			throw new ORPCError("BAD_REQUEST", { message: "The file has no records" })
		}
		if (parsed.records.length > IMPORT_MAX_ROWS) {
			throw new ORPCError("BAD_REQUEST", {
				message: `The file has ${parsed.records.length} records; one batch takes at most ${IMPORT_MAX_ROWS}`,
			})
		}

		const { live, categories } = await this.liveIndex(entity)
		// MIG-2: credential-like columns are dropped before anything is stored; an unreadable client line is not kept.
		const records = parsed.records.map(record =>
			record.parseError && entity === "users"
				? { raw: {}, parseError: record.parseError }
				: { ...record, raw: withoutSecrets(record.raw) }
		)
		const rows = classifyRecords(entity, records, live, categories)
		const count = (status: string) => rows.filter(row => row.status === status).length
		const fileName = file.name.slice(0, 255)
		const sourceChecksum = sha256Hex(bytes)

		const batchId = await db.transaction(async tx => {
			const now = new Date()
			const [batch] = await tx
				.insert(importBatches)
				.values({
					entity,
					mode: "dry-run",
					status: "validated",
					fileName,
					fileFormat: format,
					sourceChecksum,
					sourceCount: rows.length,
					validCount: count("valid"),
					invalidCount: count("invalid"),
					duplicateCount: count("duplicate"),
					reviewCount: count("review"),
					createdBy: actorId,
					createdAt: now,
					updatedAt: now,
				})
				.returning()
			if (!batch)
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The batch could not be saved" })

			for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
				await tx.insert(importRows).values(
					rows.slice(start, start + INSERT_CHUNK).map(row => ({
						batchId: batch.id,
						rowNumber: row.rowNumber,
						legacyId: row.legacyId,
						raw: row.raw,
						status: row.status,
						error: row.error,
						createdAt: now,
						updatedAt: now,
					}))
				)
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_MIGRATION,
					action: "import.batch.create",
					actorId,
					targetType: "import_batch",
					targetId: String(batch.id),
					oldValue: null,
					newValue: {
						entity,
						fileName,
						sourceChecksum,
						sourceCount: rows.length,
						valid: batch.validCount,
						invalid: batch.invalidCount,
						duplicate: batch.duplicateCount,
						review: batch.reviewCount,
					},
				},
				tx
			)
			return batch.id
		})
		return this.get(batchId)
	}

	/** Flow F step 3: start, or resume, writing the valid rows. Returns at once. */
	async commit(id: number, actorId: string | null): Promise<ImportBatch> {
		const current = await this.get(id)
		if (current.status === "committing") {
			throw new ORPCError("CONFLICT", { message: "This batch is already running" })
		}
		if (current.status === "committed") {
			throw new ORPCError("CONFLICT", { message: "This batch was already committed" })
		}

		const started = await db.transaction(async tx => {
			const [batch] = await tx
				.update(importBatches)
				.set({ mode: "commit", status: "committing", error: null, updatedAt: new Date() })
				.where(
					and(eq(importBatches.id, id), inArray(importBatches.status, ["validated", "failed"]))
				)
				.returning({ id: importBatches.id })
			if (!batch) return false
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_MIGRATION,
					action: "import.batch.commit",
					actorId,
					targetType: "import_batch",
					targetId: String(id),
					oldValue: { status: current.status },
					newValue: {
						entity: current.entity,
						resumed: current.status === "failed",
						validRows: current.validCount,
					},
				},
				tx
			)
			return true
		})
		if (!started) throw new ORPCError("CONFLICT", { message: "This batch is already running" })

		void this.run(id, actorId)
		return this.get(id)
	}

	/** The commit job. Each chunk is one transaction; each row has its own savepoint. */
	async run(id: number, actorId: string | null): Promise<void> {
		try {
			const [batch] = await db.select().from(importBatches).where(eq(importBatches.id, id))
			if (!batch) return
			const { categories, live } = await this.liveIndex(batch.entity)

			for (;;) {
				const chunk = await db
					.select()
					.from(importRows)
					.where(and(eq(importRows.batchId, id), eq(importRows.status, "valid")))
					.orderBy(asc(importRows.rowNumber))
					.limit(COMMIT_CHUNK)
				if (chunk.length === 0) break

				await db.transaction(async tx => {
					for (const row of chunk) {
						const now = new Date()
						const checked = validateRecord(batch.entity, row.raw, categories, live)
						if (!checked.ok) {
							await tx
								.update(importRows)
								.set({ status: "invalid", error: checked.error, updatedAt: now })
								.where(eq(importRows.id, row.id))
							continue
						}
						try {
							const result = await tx.transaction(savepoint =>
								this.write(savepoint, checked.value, actorId)
							)
							await tx
								.update(importRows)
								.set({
									status: result.outcome,
									targetId: result.targetId,
									error: null,
									updatedAt: now,
								})
								.where(eq(importRows.id, row.id))
						} catch (error) {
							if (error instanceof LegacyUserReviewError) {
								await tx
									.update(importRows)
									.set({ status: "review", error: error.message, updatedAt: now })
									.where(eq(importRows.id, row.id))
								continue
							}
							if (!(error instanceof ORPCError) || error.code !== "CONFLICT") throw error
							await tx
								.update(importRows)
								.set({ status: "invalid", error: error.message, updatedAt: now })
								.where(eq(importRows.id, row.id))
						}
					}
				})
				await this.recount(id)
			}

			await this.finish(id)
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			this.logger.error(`Import batch ${id} stopped: ${message}`)
			try {
				await db
					.update(importBatches)
					.set({ status: "failed", error: message.slice(0, 500), updatedAt: new Date() })
					.where(eq(importBatches.id, id))
				await this.recount(id)
			} catch (inner) {
				this.logger.error(`Could not mark import batch ${id} failed: ${String(inner)}`)
			}
		}
	}

	/** Flow F step 4 as a CSV: counts, checksums, and every invalid or duplicate row. */
	async exportReport(id: number, actorId: string | null): Promise<ExportResult> {
		const batch = await this.get(id)
		const problems = await db
			.select()
			.from(importRows)
			.where(
				and(
					eq(importRows.batchId, id),
					inArray(importRows.status, ["invalid", "duplicate", "review"])
				)
			)
			.orderBy(asc(importRows.rowNumber))

		const summary = (item: string, value: string | number | Date | null): ReportLine => ({
			section: "Summary",
			item,
			value: value instanceof Date ? value.toISOString() : String(value ?? ""),
		})
		const lines: ReportLine[] = [
			summary("Batch", batch.id),
			summary("Entity", batch.entity),
			summary("File", batch.fileName),
			summary("Format", batch.fileFormat),
			summary("Status", batch.status),
			summary("Source checksum (sha256)", batch.sourceChecksum),
			summary("Source count", batch.sourceCount),
			summary("Valid (not yet written)", batch.validCount),
			summary("Invalid", batch.invalidCount),
			summary("Duplicate", batch.duplicateCount),
			summary("Needs review", batch.reviewCount),
			summary("Imported", batch.importedCount),
			summary("Skipped (already imported)", batch.skippedCount),
			summary("Imported checksum (sha256)", batch.importedChecksum),
			summary("Committed at", batch.committedAt),
			...problems.map(row => ({
				section: `Row ${row.rowNumber}`,
				item: row.status,
				value: `${row.legacyId ?? "(no legacy_id)"}: ${row.error ?? ""}`,
			})),
		]

		// MIG-3: payment counts and amounts per day, in the file and as imported.
		if (batch.entity === "payments") lines.push(...(await this.paymentReconciliation(id)))

		const file = await this.exportService.exportTable({
			format: "csv",
			fileBaseName: `import-batch-${id}-reconciliation`,
			title: `Import batch ${id} reconciliation`,
			columns: [
				{ key: "section", header: "Section" },
				{ key: "item", header: "Item" },
				{ key: "value", header: "Value" },
			],
			rows: lines,
		})
		await this.auditService.record({
			domain: AUDIT_DOMAIN_MIGRATION,
			action: "import.batch.export",
			actorId,
			targetType: "import_batch",
			targetId: String(id),
			oldValue: null,
			newValue: { format: "csv" },
		})
		return file
	}

	private write(
		tx: DbTx,
		record: ValidRecord,
		actorId: string | null
	): Promise<LegacyImportOutcome> {
		if (record.entity === "locations") {
			return this.locationsService.importLegacy(tx, record.input, actorId)
		}
		if (record.entity === "services") {
			return this.servicesService.importLegacy(tx, record.input, actorId)
		}
		if (record.entity === "users") {
			return this.legacyUsersService.importLegacy(tx, record.input, actorId)
		}
		if (record.entity === "code_mappings") {
			return this.legacyCodeMappingsService.importLegacy(tx, record.input, actorId)
		}
		if (record.entity === "bookings") {
			return this.bookingService.importLegacy(tx, record.input, actorId)
		}
		if (record.entity === "documents") {
			return this.documentService.importLegacy(tx, record.input, actorId)
		}
		return this.paymentService.importLegacy(tx, record.input, actorId)
	}

	/** MIG-3: the live records legacy code mappings, bookings and payments resolve against. */
	private async legacyIndex(): Promise<LegacyIndex> {
		const [
			serviceRows,
			locationRows,
			mappingRows,
			userRows,
			bookingRows,
			paymentRows,
			documentRows,
		] = await Promise.all([
			db
				.select({ id: services.id, code: services.code, legacyId: services.legacyId })
				.from(services),
			db
				.select({ id: locations.id, code: locations.code, legacyId: locations.legacyId })
				.from(locations),
			db
				.select({
					kind: legacyCodeMappings.kind,
					legacyCode: legacyCodeMappings.legacyCode,
					targetId: legacyCodeMappings.targetId,
				})
				.from(legacyCodeMappings),
			db
				.select({ id: users.id, legacyId: users.legacyId })
				.from(users)
				.where(isNotNull(users.legacyId)),
			db
				.select({
					id: bookings.id,
					legacyId: bookings.legacyId,
					referenceNumber: bookings.referenceNumber,
				})
				.from(bookings),
			db
				.select({ legacyId: payments.legacyId, reference: payments.providerReference })
				.from(payments)
				.where(eq(payments.providerCode, LEGACY_PROVIDER_CODE)),
			// MIG-4: every document number is checked, QSPS-issued ones included.
			db
				.select({
					documentType: documents.documentType,
					documentNumber: documents.documentNumber,
					legacyId: documents.legacyId,
				})
				.from(documents),
		])

		// A code mapping wins over a record's own legacy_id.
		const byLegacyCode = (
			kind: "service" | "location",
			rows: { id: number; legacyId: string | null }[]
		) => {
			const map = new Map<string, number>()
			for (const row of rows) if (row.legacyId) map.set(row.legacyId.toUpperCase(), row.id)
			for (const mapping of mappingRows) {
				if (mapping.kind === kind) map.set(mapping.legacyCode, mapping.targetId)
			}
			return map
		}

		return {
			serviceIdByCode: new Map(serviceRows.map(row => [row.code.toUpperCase(), row.id])),
			locationIdByCode: new Map(locationRows.map(row => [row.code.toUpperCase(), row.id])),
			mappings: new Map(mappingRows.map(row => [`${row.kind}:${row.legacyCode}`, row.targetId])),
			serviceIdByLegacyCode: byLegacyCode("service", serviceRows),
			locationIdByLegacyCode: byLegacyCode("location", locationRows),
			userIdByLegacyId: new Map(
				userRows.flatMap(row => (row.legacyId ? [[row.legacyId, row.id] as [string, string]] : []))
			),
			bookingIdByLegacyId: new Map(
				bookingRows.flatMap(row =>
					row.legacyId ? [[row.legacyId, row.id] as [string, number]] : []
				)
			),
			bookingLegacyIdByReference: new Map(
				bookingRows.map(row => [row.referenceNumber, row.legacyId] as [string, string | null])
			),
			paymentLegacyIds: new Set(paymentRows.flatMap(row => (row.legacyId ? [row.legacyId] : []))),
			paymentReferences: new Set(
				paymentRows.flatMap(row => (row.reference ? [row.reference] : []))
			),
			documentTypes: new Set(knownDocumentTypes()),
			documentLegacyIds: new Set(documentRows.flatMap(row => (row.legacyId ? [row.legacyId] : []))),
			documentLegacyIdByNumber: new Map(
				documentRows.map(
					row =>
						[documentNumberKey(row.documentType, row.documentNumber), row.legacyId] as [
							string,
							string | null,
						]
				)
			),
		}
	}

	/** MIG-3: per Manila day, the file's payment count and amount against what was imported. */
	private async paymentReconciliation(batchId: number): Promise<ReportLine[]> {
		const rows = await db
			.select({ raw: importRows.raw, legacyId: importRows.legacyId })
			.from(importRows)
			.where(eq(importRows.batchId, batchId))
		const readable = rows.flatMap(row => {
			const amount = legacyPaymentAmount(row.raw)
			return amount ? [amount] : []
		})
		const legacyIds = rows.flatMap(row => (row.legacyId ? [row.legacyId] : []))
		const imported =
			legacyIds.length > 0
				? await db
						.select({ amountCentavos: payments.amountCentavos, paidAt: payments.createdAt })
						.from(payments)
						.where(inArray(payments.legacyId, legacyIds))
				: []

		const peso = (centavos: number) => `PHP ${(centavos / 100).toFixed(2)}`
		const side = (total: { count: number; amountCentavos: number } | null) =>
			`${total?.count ?? 0} payments, ${peso(total?.amountCentavos ?? 0)}`
		const days = reconcilePaymentTotals(totalsByManilaDay(readable), totalsByManilaDay(imported))
		const lines: ReportLine[] = days.map(day => ({
			section: `Payments ${day.day}`,
			item: day.equal ? "Equal" : "DIFFERENT",
			value: `File: ${side(day.source)}. Imported: ${side(day.imported)}.`,
		}))
		const sum = (list: { amountCentavos: number }[]) =>
			list.reduce((total, row) => total + row.amountCentavos, 0)
		const fileTotal = { count: readable.length, amountCentavos: sum(readable) }
		const importedTotal = { count: imported.length, amountCentavos: sum(imported) }
		lines.push({
			section: "Payments total",
			item:
				fileTotal.count === importedTotal.count &&
				fileTotal.amountCentavos === importedTotal.amountCentavos
					? "Equal"
					: "DIFFERENT",
			value: `File: ${side(fileTotal)}. Imported: ${side(importedTotal)}.`,
		})
		if (readable.length < rows.length) {
			lines.push({
				section: "Payments total",
				item: "Unreadable file rows",
				value: String(rows.length - readable.length),
			})
		}
		return lines
	}

	private async recount(id: number): Promise<void> {
		const counts = await db
			.select({ status: importRows.status, total: sql<number>`count(*)::int` })
			.from(importRows)
			.where(eq(importRows.batchId, id))
			.groupBy(importRows.status)
		const of = (status: string) => counts.find(count => count.status === status)?.total ?? 0
		await db
			.update(importBatches)
			.set({
				validCount: of("valid"),
				invalidCount: of("invalid"),
				duplicateCount: of("duplicate"),
				reviewCount: of("review"),
				importedCount: of("imported"),
				skippedCount: of("skipped"),
				updatedAt: new Date(),
			})
			.where(eq(importBatches.id, id))
	}

	private async finish(id: number): Promise<void> {
		await this.recount(id)
		const done = await db
			.select({ raw: importRows.raw })
			.from(importRows)
			.where(and(eq(importRows.batchId, id), inArray(importRows.status, ["imported", "skipped"])))
			.orderBy(asc(importRows.rowNumber))
		const now = new Date()
		await db
			.update(importBatches)
			.set({
				status: "committed",
				error: null,
				importedChecksum: importedChecksum(done.map(row => row.raw)),
				committedAt: now,
				updatedAt: now,
			})
			.where(eq(importBatches.id, id))
	}

	/** The live records a dry-run checks against, and the category codes services refer to. */
	private async liveIndex(
		entity: ImportEntity
	): Promise<{ live: LiveIndex; categories: Map<string, number> }> {
		const categoryRows = await db
			.select({ id: serviceCategories.id, code: serviceCategories.code })
			.from(serviceCategories)
		const categories = new Map(categoryRows.map(row => [row.code.toLowerCase(), row.id]))

		if (
			entity === "code_mappings" ||
			entity === "bookings" ||
			entity === "payments" ||
			entity === "documents"
		) {
			return {
				categories,
				live: {
					codes: new Set(),
					serviceNames: new Set(),
					legacyIds: new Set(),
					legacy: await this.legacyIndex(),
				},
			}
		}

		if (entity === "users") {
			const rows = await db
				.select({ email: users.email, mobile: users.mobile, legacyId: users.legacyId })
				.from(users)
			return {
				categories,
				live: {
					codes: new Set(),
					serviceNames: new Set(),
					legacyIds: new Set(rows.flatMap(row => (row.legacyId ? [row.legacyId] : []))),
					emails: new Set(rows.map(row => row.email.toLowerCase())),
					mobileKeys: new Set(
						rows.flatMap(row => {
							const key = row.mobile ? mobileKeyOf(row.mobile) : null
							return key ? [key] : []
						})
					),
				},
			}
		}

		if (entity === "locations") {
			const rows = await db
				.select({ code: locations.code, legacyId: locations.legacyId })
				.from(locations)
			return {
				categories,
				live: {
					codes: new Set(rows.map(row => row.code.toUpperCase())),
					legacyIds: new Set(rows.flatMap(row => (row.legacyId ? [row.legacyId] : []))),
					serviceNames: new Set(),
				},
			}
		}

		const rows = await db
			.select({
				code: services.code,
				legacyId: services.legacyId,
				name: services.name,
				serviceCategoryId: services.serviceCategoryId,
			})
			.from(services)
		return {
			categories,
			live: {
				codes: new Set(rows.map(row => row.code.toUpperCase())),
				legacyIds: new Set(rows.flatMap(row => (row.legacyId ? [row.legacyId] : []))),
				serviceNames: new Set(rows.map(row => `${row.serviceCategoryId}:${row.name}`)),
			},
		}
	}
}
