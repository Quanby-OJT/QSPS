import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { createHash } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PassThrough, Readable, Transform } from "node:stream"
import { pipeline } from "node:stream/promises"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, inArray, lt } from "drizzle-orm"

import {
	TURNOVER_LINK_DAYS,
	type TurnoverComponent,
	type TurnoverExport,
	type TurnoverExportList,
	type TurnoverManifest,
	type TurnoverManifestFile,
} from "@repo/contracts"
import { locations, serviceCategories, services, turnoverExports, users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { FILE_STORAGE, type FileStorage } from "@/common/storage/file-storage"
import { getVersionKeys } from "@/config/api-versions.config"
import { env } from "@/config/env.config"
import { generateOpenAPIDocument } from "@/config/swagger.config"
import { mergeBetterAuthSchema } from "@/utils/openapi"

import { TurnoverEncryptStream } from "./turnover-crypto"
import { buildSchemaSql, listTables, readMigrationHistory, readTable } from "./turnover-dump"
import {
	apiManifest,
	buildManifest,
	componentOf,
	copyBlock,
	csvDocument,
	EXTRA_CONFIG_KEYS,
	isExportedStoredKey,
	isSourceArchive,
	locationsStagingCsv,
	missingPartText,
	parseTurnoverKey,
	redactedConfig,
	redactEnvTemplate,
	servicesStagingCsv,
	SOURCE_MISSING_HELP,
	STORED_FILE_PREFIXES,
	storedFileArchivePath,
	turnoverStorageKey,
} from "./turnover-rules"
import { readReleaseFolder } from "./turnover-sources"
import { ZipStreamWriter, type ZipSource } from "./turnover-zip"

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
config/templates/**          the release's .env.example templates, secrets redacted
files/<storage key>          every stored file: uploads, announcement media, deposit slips, archive files
source/*.bundle              the source code with its git history (git clone <file>.bundle qsps)
source/*.tar.gz              the source code at the release commit, as plain files
source/SOURCE.json           the release tag and commit the source was taken from
docs/**                      the system documentation of the release
manifest.json                every file with its size and sha256, and each part's status

Check "components" in manifest.json first: a part marked "missing" or
"partial" says why and what to do; a missing part also leaves a MISSING.txt
in its folder.

Restore into an empty PostgreSQL database:
  psql "<url>" -v ON_ERROR_STOP=1 -f database/01-schema.sql
  psql "<url>" -v ON_ERROR_STOP=1 -f database/02-data.sql
  psql "<url>" -v ON_ERROR_STOP=1 -f database/03-constraints.sql
The role qsps_archiver (OPS-4) is referenced by audit_log_reject_change();
create it, or the app user's grants, as docs/turnover/README.md describes.

Restore stored files: copy files/ to the new storage root or bucket; the path
after files/ is the storage key the database refers to.
`

type ComponentName = TurnoverComponent["name"]

/** Records each entry's size and sha256, tagged with the part it belongs to (null: the archive's own README). */
class ArchiveRecorder {
	readonly files: (TurnoverManifestFile & { component: ComponentName | null })[] = []

	constructor(private readonly zip: ZipStreamWriter) {}

	async add(component: ComponentName | null, path: string, source: ZipSource): Promise<void> {
		const entry = await this.zip.add(path, source)
		this.files.push({ ...entry, component })
	}

	of(component: ComponentName): TurnoverManifestFile[] {
		return this.files.filter(file => file.component === component)
	}

	/** Every file for manifest.json, without the part tag. */
	manifestFiles(): TurnoverManifestFile[] {
		return this.files.map(({ path, sizeBytes, sha256 }) => ({ path, sizeBytes, sha256 }))
	}
}

interface ReleaseParts {
	sourceStatus: TurnoverComponent["status"]
	sourceNote: string | null
	docsStatus: TurnoverComponent["status"]
	docsNote: string | null
	configTemplates: boolean
}

/**
 * MIG-6 turnover export (TOR X, XVII, XXII.12), with RON-245's stored files,
 * source bundle and system docs. One background job streams the archive (a
 * ZIP, encrypted with BOQ's key) to a work file, stores it privately for the
 * requester and deletes it when it expires. Nothing large is held in memory
 * except one table of the database dump at a time.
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

	/**
	 * The job: stream the ZIP through the encryption into a work file, store
	 * it, read it back and compare checksums, then mark the export ready.
	 */
	async run(id: number): Promise<void> {
		let workDir: string | undefined
		try {
			const key = parseTurnoverKey(env.TURNOVER_EXPORT_KEY)
			await db
				.update(turnoverExports)
				.set({ status: "running", updatedAt: new Date() })
				.where(eq(turnoverExports.id, id))

			workDir = await mkdtemp(join(env.TURNOVER_WORK_DIR ?? tmpdir(), `qsps-turnover-${id}-`))
			const archivePath = join(workDir, "archive.qsps-turnover")
			const { manifest, checksum, sizeBytes } = await this.writeArchive(archivePath, key)

			const now = new Date()
			const storageKey = turnoverStorageKey(id, now)
			await this.storeFile(storageKey, archivePath)
			if ((await this.storedChecksum(storageKey)) !== checksum) {
				throw new Error("The stored archive does not match what was written")
			}

			const components = manifest.components ?? []
			await db.transaction(async tx => {
				const [row] = await tx
					.update(turnoverExports)
					.set({
						status: "ready",
						storageKey,
						sizeBytes,
						checksum,
						manifest: apiManifest(manifest),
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
							sizeBytes,
							checksum,
							formatVersion: manifest.formatVersion,
							files: manifest.files.length,
							tables: manifest.tables.length,
							components: Object.fromEntries(
								components.map(part => [
									part.name,
									{ status: part.status, files: part.fileCount, sizeBytes: part.sizeBytes },
								])
							),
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
		} finally {
			if (workDir) {
				const folder = workDir
				await rm(folder, { recursive: true, force: true }).catch((error: unknown) =>
					this.logger.warn(`Could not remove turnover work folder ${folder}: ${String(error)}`)
				)
			}
		}
	}

	/**
	 * Builds the encrypted archive at `path`: ZIP, then format 2 encryption,
	 * then sha256 and size, then the file. Returns the full manifest.
	 */
	async writeArchive(
		path: string,
		key: Buffer
	): Promise<{ manifest: TurnoverManifest; checksum: string; sizeBytes: number }> {
		const hash = createHash("sha256")
		let sizeBytes = 0
		const measure = new Transform({
			transform(chunk: Buffer, _encoding, callback) {
				hash.update(chunk)
				sizeBytes += chunk.length
				callback(null, chunk)
			},
		})
		const zipOut = new PassThrough()
		const written = pipeline(
			zipOut,
			new TurnoverEncryptStream(key),
			measure,
			createWriteStream(path)
		)
		let manifest: TurnoverManifest
		try {
			manifest = await this.build(new ZipStreamWriter(zipOut))
		} catch (error) {
			zipOut.destroy(error instanceof Error ? error : new Error(String(error)))
			await written.catch(() => undefined)
			throw error
		}
		await written
		return { manifest, checksum: hash.digest("hex"), sizeBytes }
	}

	/** The encrypted file as a stream, for the requester only, while ready and not expired. Audited. */
	async download(
		id: number,
		actorId: string | null
	): Promise<{ fileName: string; sizeBytes: number | null; body: Readable }> {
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
		const body = await this.openStored(row.storageKey)
		if (!body) throw new ORPCError("CONFLICT", { message: "The archive file is missing" })

		try {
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
		} catch (error) {
			body.destroy()
			throw error
		}
		return { fileName: `qsps-turnover-${id}.qsps-turnover`, sizeBytes: row.sizeBytes, body }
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

	/** Stores the work file without loading it into memory when the storage can. */
	private async storeFile(key: string, path: string): Promise<void> {
		if (this.storage.putFile) {
			await this.storage.putFile(key, path, "application/octet-stream")
			return
		}
		await this.storage.put(key, await readFile(path), "application/octet-stream")
	}

	private async openStored(key: string): Promise<Readable | null> {
		if (this.storage.openRead) return this.storage.openRead(key)
		const body = await this.storage.read(key)
		return body ? Readable.from([Buffer.from(body)]) : null
	}

	/** sha256 of what storage holds under `key`, read as a stream; null when missing. */
	private async storedChecksum(key: string): Promise<string | null> {
		const body = await this.openStored(key)
		if (!body) return null
		const hash = createHash("sha256")
		for await (const chunk of body) hash.update(chunk as Buffer)
		return hash.digest("hex")
	}

	/** Everything in the archive. The database comes from one read-only snapshot so its files agree. */
	private async build(zip: ZipStreamWriter): Promise<TurnoverManifest> {
		const createdAt = new Date()
		const archive = new ArchiveRecorder(zip)

		const tableCounts = await db.transaction(
			async tx => {
				const schema = await buildSchemaSql(tx)
				await archive.add("database", "database/01-schema.sql", schema.pre)
				await archive.add("database", "database/03-constraints.sql", schema.post)

				const counts: { name: string; rows: number }[] = []
				const data: string[] = [
					"-- QSPS data: run after 01-schema.sql.",
					"SET client_encoding = 'UTF8';",
					"",
				]
				for (const table of await listTables(tx)) {
					const rows = await readTable(tx, table)
					data.push(copyBlock(table.name, table.columns, rows))
					await archive.add("database", `csv/${table.name}.csv`, csvDocument(table.columns, rows))
					counts.push({ name: table.name, rows: rows.length })
				}
				await archive.add("database", "database/02-data.sql", data.join("\n"))

				const locationRows = await tx.select().from(locations).orderBy(asc(locations.id))
				await archive.add("database", "staging/locations.csv", locationsStagingCsv(locationRows))
				const serviceRows = await tx
					.select({ service: services, categoryCode: serviceCategories.code })
					.from(services)
					.innerJoin(serviceCategories, eq(services.serviceCategoryId, serviceCategories.id))
					.orderBy(asc(services.id))
				await archive.add(
					"database",
					"staging/services.csv",
					servicesStagingCsv(
						serviceRows.map(({ service, categoryCode }) => ({ ...service, categoryCode }))
					)
				)

				await archive.add(
					"database",
					"migrations.json",
					JSON.stringify(await readMigrationHistory(tx), null, 2)
				)
				return counts
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)

		for (const version of getVersionKeys()) {
			const spec = await mergeBetterAuthSchema(await generateOpenAPIDocument(version), version)
			await archive.add("openapi", `openapi/${version}.json`, JSON.stringify(spec, null, 2))
		}

		const settings: Record<string, string | undefined> = {}
		for (const name of [...Object.keys(env), ...EXTRA_CONFIG_KEYS]) {
			const value = process.env[name] ?? (env as Record<string, unknown>)[name]
			settings[name] = value === undefined || value === null ? undefined : String(value)
		}
		await archive.add("config", "config.env", redactedConfig(settings))

		const storedNote = await this.addStoredFiles(archive)
		const release = await this.addReleaseFolder(archive)
		await archive.add(null, "README.txt", RESTORE_README)

		const components: TurnoverComponent[] = [
			componentOf(
				"database",
				archive.of("database"),
				"included",
				`${tableCounts.length} tables: schema, data, CSV and migration history`
			),
			componentOf("openapi", archive.of("openapi"), "included", null),
			componentOf(
				"config",
				archive.of("config"),
				"included",
				release.configTemplates
					? "config.env and the release's env templates, secrets redacted"
					: "config.env, secrets redacted. The env templates come with the release folder, which is missing."
			),
			componentOf(
				"storedFiles",
				archive.of("storedFiles"),
				storedNote ? "partial" : "included",
				storedNote
			),
			componentOf("source", archive.of("source"), release.sourceStatus, release.sourceNote),
			componentOf("docs", archive.of("docs"), release.docsStatus, release.docsNote),
		]

		const manifest = buildManifest(archive.manifestFiles(), tableCounts, components, createdAt)
		await zip.add("manifest.json", JSON.stringify(manifest, null, 2))
		await zip.finish()
		return manifest
	}

	/**
	 * Every stored file under files/<key>, streamed one at a time. A file
	 * deleted between the listing and the read is named in the note (partial).
	 */
	private async addStoredFiles(archive: ArchiveRecorder): Promise<string | null> {
		const gone: string[] = []
		for (const prefix of STORED_FILE_PREFIXES) {
			const keys = (await this.storage.list(prefix))
				.map(file => file.key)
				.filter(isExportedStoredKey)
				.sort()
			for (const key of keys) {
				const body = await this.openStored(key)
				if (!body) {
					gone.push(key)
					continue
				}
				await archive.add("storedFiles", storedFileArchivePath(key), body)
			}
		}
		if (gone.length === 0) return null
		const listed = gone.slice(0, 20).join(", ")
		return `${gone.length} stored file(s) were deleted while the archive was built: ${listed}${gone.length > 20 ? ", ..." : ""}`
	}

	/** The release folder (TURNOVER_SOURCE_DIR): source bundle, docs and env templates. */
	private async addReleaseFolder(archive: ArchiveRecorder): Promise<ReleaseParts> {
		const folder = await readReleaseFolder(env.TURNOVER_SOURCE_DIR)
		for (const file of folder.files) {
			if (file.component === "config") {
				const text = await readFile(file.absolutePath, "utf8")
				await archive.add("config", file.archivePath, redactEnvTemplate(text))
			} else {
				await archive.add(file.component, file.archivePath, createReadStream(file.absolutePath))
			}
		}
		const problem = folder.problem ? `${folder.problem} ${SOURCE_MISSING_HELP}` : null
		const skipped =
			folder.skipped.length > 0 ? ` Left out on purpose: ${folder.skipped.join(", ")}.` : ""

		const sourceFiles = archive.of("source")
		let sourceStatus: TurnoverComponent["status"] = "included"
		let sourceNote: string | null = `Release folder included.${skipped}`
		if (!sourceFiles.some(file => isSourceArchive(file.path))) {
			sourceStatus = "missing"
			sourceNote =
				problem ??
				`The release folder has no source bundle (*.bundle or *.tar.gz). ${SOURCE_MISSING_HELP}${skipped}`
			await archive.add("source", "source/MISSING.txt", missingPartText("source", sourceNote))
		} else if (!sourceFiles.some(file => file.path === "source/SOURCE.json")) {
			sourceStatus = "partial"
			sourceNote = `source/SOURCE.json (the release tag and commit) is missing; check the bundle's commit by hand.${skipped}`
		}

		let docsStatus: TurnoverComponent["status"] = "included"
		let docsNote: string | null = null
		if (archive.of("docs").length === 0) {
			docsStatus = "missing"
			docsNote = problem ?? `The release folder has no docs/ folder. ${SOURCE_MISSING_HELP}`
			await archive.add("docs", "docs/MISSING.txt", missingPartText("docs", docsNote))
		}
		return {
			sourceStatus,
			sourceNote,
			docsStatus,
			docsNote,
			configTemplates: archive.of("config").some(file => file.path.startsWith("config/templates/")),
		}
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
