import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, inArray, lt } from "drizzle-orm"

import {
	TURNOVER_LINK_DAYS,
	type TurnoverExport,
	type TurnoverExportList,
	type TurnoverManifest,
} from "@repo/contracts"
import { locations, serviceCategories, services, turnoverExports, users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { buildZip } from "@/common/export/zip"
import { FILE_STORAGE, type FileStorage } from "@/common/storage/file-storage"
import { getVersionKeys } from "@/config/api-versions.config"
import { env } from "@/config/env.config"
import { generateOpenAPIDocument } from "@/config/swagger.config"
import { mergeBetterAuthSchema } from "@/utils/openapi"

import { buildSchemaSql, listTables, readMigrationHistory, readTable } from "./turnover-dump"
import {
	buildManifest,
	copyBlock,
	csvDocument,
	encryptArchive,
	EXTRA_CONFIG_KEYS,
	locationsStagingCsv,
	parseTurnoverKey,
	redactedConfig,
	servicesStagingCsv,
	sha256Hex,
	turnoverStorageKey,
	type ArchiveFile,
} from "./turnover-rules"

const AUDIT_DOMAIN_MIGRATION = "migration"
const LIST_LIMIT = 20
const DAY_MS = 24 * 60 * 60 * 1000

type ExportRow = typeof turnoverExports.$inferSelect

const RESTORE_README = `QSPS turnover archive

database/01-schema.sql       tables, sequences, functions (run first)
database/02-data.sql         every table's rows as COPY blocks
database/03-constraints.sql  keys, indexes, triggers, sequence values (run last)
csv/<table>.csv              every table as CSV (empty cell = empty or null)
staging/*.csv                Locations and Services in the legacy import layout
openapi/<version>.json       the API specification
migrations.json              the Drizzle migration history
config.env                   configuration at export time, secrets redacted
manifest.json                every file with its size and sha256

Restore into an empty PostgreSQL database:
  psql "<url>" -v ON_ERROR_STOP=1 -f database/01-schema.sql
  psql "<url>" -v ON_ERROR_STOP=1 -f database/02-data.sql
  psql "<url>" -v ON_ERROR_STOP=1 -f database/03-constraints.sql
The role qsps_archiver (OPS-4) is referenced by audit_log_reject_change();
create it, or the app user's grants, as docs/turnover/README.md describes.
`

/**
 * MIG-6 turnover export (TOR X, XVII, XXII.12). One background job builds the
 * archive from a single read-only snapshot, encrypts it with BOQ's key and
 * keeps it in private storage for the requester until it expires.
 */
@Injectable()
export class TurnoverService implements OnModuleInit {
	private readonly logger = new Logger(TurnoverService.name)

	constructor(
		private readonly auditService: AuditService,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage
	) {}

	/** An export still queued or running at start-up lost its job when the server stopped. */
	async onModuleInit(): Promise<void> {
		try {
			await db
				.update(turnoverExports)
				.set({
					status: "failed",
					error: "The server stopped during the export. Request a new one.",
					updatedAt: new Date(),
				})
				.where(inArray(turnoverExports.status, ["queued", "running"]))
		} catch (error) {
			this.logger.warn(`Could not check for interrupted turnover exports: ${String(error)}`)
		}
	}

	async list(actorId: string | null): Promise<TurnoverExportList> {
		const rows = await db
			.select({ row: turnoverExports, email: users.email })
			.from(turnoverExports)
			.leftJoin(users, eq(users.id, turnoverExports.requestedBy))
			.orderBy(desc(turnoverExports.id))
			.limit(LIST_LIMIT)
		const now = new Date()
		return {
			keyConfigured: Boolean(env.TURNOVER_EXPORT_KEY),
			exports: rows.map(({ row, email }) => this.toExport(row, email, actorId, now)),
		}
	}

	async request(actorId: string | null): Promise<TurnoverExport> {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to request an export" })
		try {
			parseTurnoverKey(env.TURNOVER_EXPORT_KEY)
		} catch (error) {
			throw new ORPCError("CONFLICT", {
				message: `${error instanceof Error ? error.message : String(error)}. BOQ supplies this key; set it on the server first.`,
			})
		}
		const [busy] = await db
			.select({ id: turnoverExports.id })
			.from(turnoverExports)
			.where(inArray(turnoverExports.status, ["queued", "running"]))
			.limit(1)
		if (busy) {
			throw new ORPCError("CONFLICT", { message: `Export #${busy.id} is still being built` })
		}

		const created = await db.transaction(async tx => {
			const now = new Date()
			const [row] = await tx
				.insert(turnoverExports)
				.values({ status: "queued", requestedBy: actorId, createdAt: now, updatedAt: now })
				.returning()
			if (!row)
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The export could not be saved" })
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_MIGRATION,
					action: "turnover.request",
					actorId,
					targetType: "turnover_export",
					targetId: String(row.id),
					oldValue: null,
					newValue: { status: "queued" },
				},
				tx
			)
			return row
		})

		void this.run(created.id)
		return this.toExport(created, null, actorId, new Date())
	}

	/** The job: build, zip, encrypt, store, read back and compare, then mark ready. */
	async run(id: number): Promise<void> {
		try {
			const key = parseTurnoverKey(env.TURNOVER_EXPORT_KEY)
			await db
				.update(turnoverExports)
				.set({ status: "running", updatedAt: new Date() })
				.where(eq(turnoverExports.id, id))

			const { files, manifest } = await this.build()
			const encrypted = encryptArchive(
				buildZip(files.map(file => ({ name: file.path, data: file.data }))),
				key
			)
			const now = new Date()
			const storageKey = turnoverStorageKey(id, now)
			const checksum = sha256Hex(encrypted)
			await this.storage.put(storageKey, encrypted, "application/octet-stream")
			const stored = await this.storage.read(storageKey)
			if (!stored || sha256Hex(stored) !== checksum) {
				throw new Error("The stored archive does not match what was written")
			}

			await db.transaction(async tx => {
				const [row] = await tx
					.update(turnoverExports)
					.set({
						status: "ready",
						storageKey,
						sizeBytes: encrypted.length,
						checksum,
						manifest,
						error: null,
						completedAt: now,
						expiresAt: new Date(now.getTime() + TURNOVER_LINK_DAYS * DAY_MS),
						updatedAt: now,
					})
					.where(eq(turnoverExports.id, id))
					.returning()
				await this.auditService.record(
					{
						domain: AUDIT_DOMAIN_MIGRATION,
						action: "turnover.ready",
						actorId: null,
						targetType: "turnover_export",
						targetId: String(id),
						oldValue: null,
						newValue: {
							requestedBy: row?.requestedBy ?? null,
							sizeBytes: encrypted.length,
							checksum,
							files: manifest.files.length,
							tables: manifest.tables.length,
						},
					},
					tx
				)
			})
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			this.logger.error(`Turnover export ${id} failed: ${message}`)
			try {
				await db
					.update(turnoverExports)
					.set({ status: "failed", error: message.slice(0, 500), updatedAt: new Date() })
					.where(eq(turnoverExports.id, id))
				await this.auditService.record({
					domain: AUDIT_DOMAIN_MIGRATION,
					action: "turnover.failed",
					actorId: null,
					targetType: "turnover_export",
					targetId: String(id),
					oldValue: null,
					newValue: { error: message.slice(0, 500) },
				})
			} catch (inner) {
				this.logger.error(`Could not mark turnover export ${id} failed: ${String(inner)}`)
			}
		}
	}

	/** The encrypted file, for the requester only, while ready and not expired. Audited. */
	async download(
		id: number,
		actorId: string | null
	): Promise<{ fileName: string; body: Uint8Array }> {
		const [row] = await db.select().from(turnoverExports).where(eq(turnoverExports.id, id))
		if (!row) throw new ORPCError("NOT_FOUND", { message: `Turnover export ${id} was not found` })
		if (row.requestedBy !== actorId) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_MIGRATION,
				action: "turnover.download",
				outcome: "denied",
				actorId,
				targetType: "turnover_export",
				targetId: String(id),
				reason: "not the requester",
			})
			throw new ORPCError("FORBIDDEN", {
				message: "Only the person who requested this export can download it",
			})
		}
		const now = new Date()
		if (row.status !== "ready" || !row.storageKey || !row.expiresAt || row.expiresAt <= now) {
			throw new ORPCError("CONFLICT", { message: "This export is not available for download" })
		}
		const body = await this.storage.read(row.storageKey)
		if (!body) throw new ORPCError("CONFLICT", { message: "The archive file is missing" })

		await db.transaction(async tx => {
			await tx
				.update(turnoverExports)
				.set({ downloadCount: row.downloadCount + 1, lastDownloadedAt: now, updatedAt: now })
				.where(eq(turnoverExports.id, id))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_MIGRATION,
					action: "turnover.download",
					actorId,
					targetType: "turnover_export",
					targetId: String(id),
					oldValue: null,
					newValue: { download: row.downloadCount + 1, checksum: row.checksum },
				},
				tx
			)
		})
		return { fileName: `qsps-turnover-${id}.qsps-turnover`, body }
	}

	/** Daily: delete archives past their link and mark them expired. */
	@Cron("30 3 * * *", { timeZone: "Asia/Manila" })
	async expireDue(now: Date = new Date()): Promise<number> {
		const due = await db
			.select()
			.from(turnoverExports)
			.where(and(eq(turnoverExports.status, "ready"), lt(turnoverExports.expiresAt, now)))
			.orderBy(asc(turnoverExports.id))
		for (const row of due) {
			try {
				if (row.storageKey) await this.storage.delete(row.storageKey)
				await db.transaction(async tx => {
					await tx
						.update(turnoverExports)
						.set({ status: "expired", updatedAt: new Date() })
						.where(eq(turnoverExports.id, row.id))
					await this.auditService.record(
						{
							domain: AUDIT_DOMAIN_MIGRATION,
							action: "turnover.expire",
							actorId: null,
							targetType: "turnover_export",
							targetId: String(row.id),
							oldValue: { status: "ready" },
							newValue: { status: "expired" },
						},
						tx
					)
				})
			} catch (error) {
				this.logger.error(`Could not expire turnover export ${row.id}: ${String(error)}`)
			}
		}
		return due.length
	}

	/** Everything in the archive, from one read-only snapshot so the files agree. */
	private async build(): Promise<{ files: ArchiveFile[]; manifest: TurnoverManifest }> {
		const createdAt = new Date()
		const files: ArchiveFile[] = []
		const add = (path: string, content: string) =>
			files.push({ path, data: Buffer.from(content, "utf8") })

		const tableCounts = await db.transaction(
			async tx => {
				const schema = await buildSchemaSql(tx)
				add("database/01-schema.sql", schema.pre)
				add("database/03-constraints.sql", schema.post)

				const counts: { name: string; rows: number }[] = []
				const data: string[] = [
					"-- QSPS data: run after 01-schema.sql.",
					"SET client_encoding = 'UTF8';",
					"",
				]
				for (const table of await listTables(tx)) {
					const rows = await readTable(tx, table)
					data.push(copyBlock(table.name, table.columns, rows))
					add(`csv/${table.name}.csv`, csvDocument(table.columns, rows))
					counts.push({ name: table.name, rows: rows.length })
				}
				add("database/02-data.sql", data.join("\n"))

				const locationRows = await tx.select().from(locations).orderBy(asc(locations.id))
				add("staging/locations.csv", locationsStagingCsv(locationRows))
				const serviceRows = await tx
					.select({ service: services, categoryCode: serviceCategories.code })
					.from(services)
					.innerJoin(serviceCategories, eq(services.serviceCategoryId, serviceCategories.id))
					.orderBy(asc(services.id))
				add(
					"staging/services.csv",
					servicesStagingCsv(
						serviceRows.map(({ service, categoryCode }) => ({ ...service, categoryCode }))
					)
				)

				add("migrations.json", JSON.stringify(await readMigrationHistory(tx), null, 2))
				return counts
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)

		for (const version of getVersionKeys()) {
			const spec = await mergeBetterAuthSchema(await generateOpenAPIDocument(version), version)
			add(`openapi/${version}.json`, JSON.stringify(spec, null, 2))
		}

		const settings: Record<string, string | undefined> = {}
		for (const name of [...Object.keys(env), ...EXTRA_CONFIG_KEYS]) {
			const value = process.env[name] ?? (env as Record<string, unknown>)[name]
			settings[name] = value === undefined || value === null ? undefined : String(value)
		}
		add("config.env", redactedConfig(settings))
		add("README.txt", RESTORE_README)

		const manifest = buildManifest(files, tableCounts, createdAt)
		add("manifest.json", JSON.stringify(manifest, null, 2))
		return { files, manifest }
	}

	private toExport(
		row: ExportRow,
		email: string | null,
		actorId: string | null,
		now: Date
	): TurnoverExport {
		return {
			id: row.id,
			status: row.status,
			requestedByEmail: email,
			sizeBytes: row.sizeBytes,
			checksum: row.checksum,
			manifest: (row.manifest as TurnoverManifest | null) ?? null,
			error: row.error,
			expiresAt: row.expiresAt,
			downloadCount: row.downloadCount,
			lastDownloadedAt: row.lastDownloadedAt,
			createdAt: row.createdAt,
			completedAt: row.completedAt,
			canDownload:
				row.status === "ready" &&
				row.requestedBy === actorId &&
				row.expiresAt !== null &&
				row.expiresAt > now,
		}
	}
}
