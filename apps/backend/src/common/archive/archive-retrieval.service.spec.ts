import { db } from "@/common/database/database.client"

import { ArchiveRetrievalService, capMatches } from "./archive-retrieval.service"
import { encodeArchive, sha256Hex } from "./archive-rules"

// @repo/contracts' index loads every oRPC contract, and @orpc/contract is
// ESM-only, which Jest cannot load. The service needs only these values.
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/modules/v1/archive/archive.schema")
)

jest.mock("@/common/database/database.client", () => ({ db: { select: jest.fn() } }))

jest.mock("@/common/export/export.service", () => ({ ExportService: jest.fn() }))

/** db.select() resolving to these archive_batches rows however it is chained. */
function batches(rows: unknown[]) {
	const chain: Record<string, unknown> = {}
	for (const step of ["from", "where", "orderBy"]) chain[step] = () => chain
	chain.limit = () => Promise.resolve(rows)
	jest.mocked(db.select).mockReturnValue(chain as never)
}

const notificationRows = [
	{
		id: 1,
		userId: "client-1",
		channel: "email",
		template: "booking_confirmed",
		payload: { referenceNumber: "QSPS-260115-AB12CD" },
		status: "sent",
		attempts: 1,
		dedupeKey: "booking_confirmed:31",
		nextAttemptAt: "2026-01-15T00:30:00.000Z",
		createdAt: "2026-01-15T00:30:00.000Z",
	},
	{
		id: 2,
		userId: "client-2",
		channel: "sms",
		template: "payment_received",
		payload: { referenceNumber: "QSPS-260116-ZZ99YY" },
		status: "sent",
		attempts: 1,
		dedupeKey: "payment_received:32",
		nextAttemptAt: "2026-01-16T00:30:00.000Z",
		createdAt: "2026-01-16T00:30:00.000Z",
	},
]

const paymentEventRows = [
	{
		id: 9,
		paymentId: 12,
		providerCode: "fake",
		providerEventId: "evt_123",
		payload: { status: "paid" },
		signatureValid: true,
		processedAt: "2026-01-15T00:31:00.000Z",
		createdAt: "2026-01-15T00:30:30.000Z",
	},
]

function fileOf(rows: unknown[], key: string, dataClass: string) {
	const bytes = encodeArchive(rows)
	return { bytes, batch: { dataClass, storageKey: key, checksum: sha256Hex(bytes) } }
}

describe("ArchiveRetrievalService (RON-244)", () => {
	const audit = { record: jest.fn().mockResolvedValue(undefined) }
	const exportService = {
		exportTable: jest.fn(async (options: { rows: Record<string, unknown>[] }) => ({
			fileName: "qsps-archived.csv",
			mimeType: "text/csv; charset=utf-8",
			buffer: Buffer.from(options.rows.map(row => JSON.stringify(row)).join("\n")),
		})),
	}
	const files = new Map<string, Uint8Array>()
	const storage = { read: jest.fn(async (key: string) => files.get(key) ?? null) }
	const service = new ArchiveRetrievalService(
		storage as never,
		audit as never,
		exportService as never
	)

	beforeEach(() => {
		jest.clearAllMocks()
		files.clear()
	})

	it("finds an archived notification by date range and reference, and audits the search", async () => {
		const file = fileOf(notificationRows, "archive/notifications/a.jsonl.gz", "notifications")
		files.set(file.batch.storageKey, file.bytes)
		batches([file.batch])

		const result = await service.searchNotifications(
			{ from: "2026-01-15", to: "2026-01-15", reference: "AB12CD" },
			"auditor-1"
		)

		expect(result.entries.map(entry => entry.id)).toEqual([1])
		expect(result.entries[0]).toMatchObject({ template: "booking_confirmed", userId: "client-1" })
		expect(result).toMatchObject({ truncated: false, unreadableFiles: 0 })
		expect(audit.record).toHaveBeenCalledWith({
			domain: "archive",
			action: "archive.search",
			actorId: "auditor-1",
			targetType: "notifications",
			targetId: null,
			newValue: {
				filters: { from: "2026-01-15", to: "2026-01-15", reference: "AB12CD" },
				rowCount: 1,
				truncated: false,
				unreadableFiles: 0,
			},
		})
	})

	it("finds an archived payment event by provider event id, newest first", async () => {
		const file = fileOf(paymentEventRows, "archive/payment_events/a.jsonl.gz", "payment_events")
		files.set(file.batch.storageKey, file.bytes)
		batches([file.batch])

		const result = await service.searchPaymentEvents({ reference: "evt_123" }, "auditor-1")

		expect(result.entries).toEqual([
			expect.objectContaining({ id: 9, paymentId: 12, providerEventId: "evt_123" }),
		])
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "archive.search", targetType: "payment_events" })
		)
	})

	it("counts a file whose checksum does not match and never uses it", async () => {
		const file = fileOf(notificationRows, "archive/notifications/a.jsonl.gz", "notifications")
		files.set(file.batch.storageKey, file.bytes)
		batches([{ ...file.batch, checksum: "0".repeat(64) }])

		const result = await service.searchNotifications({}, "auditor-1")

		expect(result).toEqual({ entries: [], truncated: false, unreadableFiles: 1 })
	})

	it.each([
		["notifications", notificationRows, "archive/notifications/a.jsonl.gz", 2],
		["payment_events", paymentEventRows, "archive/payment_events/a.jsonl.gz", 1],
	] as const)(
		"exports archived %s as CSV and audits the export",
		async (dataClass, rows, key, count) => {
			const file = fileOf([...rows], key, dataClass)
			files.set(key, file.bytes)
			batches([file.batch])

			const result = await service.exportCsv({ dataClass }, "auditor-1")

			expect(exportService.exportTable).toHaveBeenCalledWith(
				expect.objectContaining({ format: "csv" })
			)
			expect(result).toMatchObject({ rowCount: count, mimeType: "text/csv; charset=utf-8" })
			expect(Buffer.from(result.contentBase64, "base64").toString("utf8")).toContain('"id":')
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "archive.export",
					targetType: dataClass,
					newValue: expect.objectContaining({ rowCount: count }),
				})
			)
		}
	)

	it("keeps at most 500 matches and marks the rest as truncated", () => {
		const found = {
			entries: Array.from({ length: 501 }, (_, id) => id),
			truncated: false,
			unreadableFiles: 0,
		}
		const capped = capMatches(found, () => true)
		expect(capped.entries).toHaveLength(500)
		expect(capped.truncated).toBe(true)
	})
})
