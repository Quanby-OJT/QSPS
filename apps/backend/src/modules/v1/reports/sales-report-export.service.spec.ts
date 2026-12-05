import { EventEmitter } from "node:events"
import { crc32, inflateSync } from "node:zlib"
import type { Response } from "express"

import type { SalesReportRow } from "@repo/contracts"

import type { AuditService } from "@/common/audit/audit.service"
import { ExportService } from "@/common/export/export.service"
import { NATIONWIDE_SCOPE } from "@/common/scope/scope-match"

import { SalesReportExportService } from "./sales-report-export.service"
import type { SalesReportService } from "./sales-report.service"

jest.mock("./sales-report.service", () => ({ SalesReportService: jest.fn() }))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: jest.fn() }))

const row: SalesReportRow = {
	paymentId: 1,
	receivedAt: "2026-11-25T09:30:00.000Z",
	adjustedAt: null,
	receiptNumber: "R-001",
	referenceNumber: "B-001",
	client: "=Test Client",
	services: ["Service & More"],
	channel: "onsite",
	cashier: "Test Cashier",
	transactionNumber: null,
	isSimulated: false,
	feeCentavos: 2500,
	convenienceFeeCentavos: 100,
	totalCentavos: 2600,
	section: "collection",
}

function sheetXml(file: Buffer) {
	const end = file.length - 22
	expect(file.readUInt32LE(end)).toBe(0x06054b50)
	let directory = file.readUInt32LE(end + 16)
	while (directory < end) {
		expect(file.readUInt32LE(directory)).toBe(0x02014b50)
		const length = file.readUInt16LE(directory + 28)
		const name = file.toString("utf8", directory + 46, directory + 46 + length)
		if (name === "xl/worksheets/sheet1.xml") {
			const local = file.readUInt32LE(directory + 42)
			const start = local + 30 + file.readUInt16LE(local + 26)
			const data = file.subarray(start, start + file.readUInt32LE(directory + 20))
			expect(crc32(data)).toBe(file.readUInt32LE(directory + 16))
			return data.toString("utf8")
		}
		directory += 46 + length
	}
	throw new Error("Worksheet missing")
}

function pdfText(file: Buffer) {
	const streams = file.toString("latin1").matchAll(/\bstream\r?\n([\s\S]*?)\r?\nendstream/g)
	return [...streams]
		.map(match => {
			const data = inflateSync(Buffer.from(match[1]!, "latin1")).toString("ascii")
			return [...data.matchAll(/<([0-9a-f]+)>/g)]
				.map(token => Buffer.from(token[1]!, "hex").toString("latin1"))
				.join("")
		})
		.join("")
}

describe("sales report exports", () => {
	it.each(["csv", "xlsx", "pdf"] as const)(
		"writes the complete %s report with separate adjustments and matching totals",
		async format => {
			const rows = {
				async *[Symbol.asyncIterator]() {
					await Promise.resolve()
					yield row
					yield {
						...row,
						paymentId: 2,
						receiptNumber: "R-002",
						referenceNumber: "B-002",
						section: "refund" as const,
					}
					yield {
						...row,
						paymentId: 3,
						receiptNumber: "R-003",
						referenceNumber: "B-003",
						section: "forfeiture" as const,
					}
				},
			}
			const reports = {
				withRows: async (
					_filters: unknown,
					_scope: unknown,
					consume: (input: AsyncIterable<SalesReportRow>) => Promise<void>
				) => consume(rows),
			}
			const record = jest.fn().mockResolvedValue(undefined)
			const service = new SalesReportExportService(
				reports as unknown as SalesReportService,
				new ExportService(),
				{ record } as unknown as AuditService
			)
			const response = new EventEmitter() as unknown as Response
			const exportFile = await service.download(
				{ dateFrom: "2026-11-01", dateTo: "2026-11-30", format },
				NATIONWIDE_SCOPE,
				"reporter",
				response
			)
			const chunks: Buffer[] = []
			for await (const chunk of exportFile.getStream() as AsyncIterable<Buffer>) {
				chunks.push(chunk)
			}
			const file = Buffer.concat(chunks)
			const content =
				format === "xlsx"
					? sheetXml(file)
					: format === "pdf"
						? pdfText(file)
						: file.toString("utf8")
			expect(content).toContain("Net collections")
			expect(content).toContain("26.00")
			expect(content.indexOf("B-001")).toBeLessThan(content.indexOf("Net collections"))
			expect(content.indexOf("B-002")).toBeGreaterThan(content.indexOf("Refunds and forfeitures"))
			expect(content.indexOf("B-003")).toBeGreaterThan(content.indexOf("Refunds and forfeitures"))
			if (format === "csv") expect(content).toContain("'=Test Client")
			if (format === "xlsx") expect(content).toContain("&apos;=Test Client")
			expect(record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "sales.export",
					newValue: expect.objectContaining({ collections: 1, refunds: 1, forfeitures: 1 }),
				})
			)
		}
	)
})
