import { Injectable, Logger, StreamableFile } from "@nestjs/common"
import { createReadStream, createWriteStream } from "node:fs"
import { mkdtemp, rm, rmdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Response } from "express"

import type { SalesReportExport, SalesReportRow, SalesReportTotals } from "@repo/contracts"

import { AuditService } from "@/common/audit/audit.service"
import { ExportService } from "@/common/export/export.service"
import type { ResolvedScope } from "@/common/scope/scope-match"

import { SalesTotals } from "./sales-report-rules"
import { SalesReportService } from "./sales-report.service"

const mimeTypes = {
	csv: "text/csv; charset=utf-8",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	pdf: "application/pdf",
}

const columns = [
	{ key: "section", header: "Section" },
	{ key: "receivedAt", header: "Received (UTC)" },
	{ key: "adjustedAt", header: "Settled (UTC)" },
	{ key: "receiptNumber", header: "Receipt number" },
	{ key: "referenceNumber", header: "Reference number" },
	{ key: "transactionNumber", header: "Transaction number" },
	{ key: "demo", header: "Demo" },
	{ key: "client", header: "Client" },
	{ key: "services", header: "Services" },
	{ key: "channel", header: "Channel" },
	{ key: "cashier", header: "Collector" },
	{ key: "count", header: "Payments" },
	{ key: "fee", header: "Fee (PHP)" },
	{ key: "convenienceFee", header: "Convenience fee (PHP)" },
	{ key: "total", header: "Total (PHP)" },
] as const

function moneyCells(totals: Omit<SalesReportTotals, "count">) {
	return {
		fee: (totals.feeCentavos / 100).toFixed(2),
		convenienceFee: (totals.convenienceFeeCentavos / 100).toFixed(2),
		total: (totals.totalCentavos / 100).toFixed(2),
	}
}

function paymentCells(row: SalesReportRow) {
	return {
		section:
			row.section === "collection"
				? "Collection"
				: row.section === "refund"
					? "Refunded"
					: "Forfeited",
		receivedAt: row.receivedAt,
		adjustedAt: row.adjustedAt ?? "",
		receiptNumber: row.receiptNumber,
		referenceNumber: row.referenceNumber,
		transactionNumber: row.transactionNumber ?? "",
		demo: row.isSimulated ? "Demo" : "",
		client: row.client,
		services: row.services,
		channel: row.channel,
		cashier: row.cashier,
		count: "",
		...moneyCells(row),
	}
}

type ExportRow = Partial<ReturnType<typeof paymentCells>>

@Injectable()
export class SalesReportExportService {
	private readonly logger = new Logger(SalesReportExportService.name)

	constructor(
		private readonly reports: SalesReportService,
		private readonly exporter: ExportService,
		private readonly audit: AuditService
	) {}

	async download(
		input: SalesReportExport,
		scope: ResolvedScope,
		actorId: string | null,
		response: Response
	): Promise<StreamableFile> {
		const { format, ...filters } = input
		const directory = await mkdtemp(join(tmpdir(), "qsps-sales-"))
		const fileName = `qsps-sales-${filters.dateFrom}_${filters.dateTo}.${format}`
		const path = join(directory, fileName)
		const controller = new AbortController()
		const onClose = () => controller.abort()
		response.once("close", onClose)
		if (response.destroyed) onClose()
		const totals = new SalesTotals()

		try {
			await this.reports.withRows(filters, scope, rows =>
				this.exporter.writeTable<ExportRow>(
					{
						format,
						title: `QSPS Sales and Collections | ${filters.dateFrom} to ${filters.dateTo} (Manila)`,
						columns: [...columns],
						rows: this.exportRows(rows, totals, controller.signal),
					},
					createWriteStream(path, { flags: "wx", mode: 0o600 })
				)
			)
			controller.signal.throwIfAborted()
			await this.audit.record({
				domain: "reports",
				action: "sales.export",
				actorId,
				targetType: "sales_report",
				newValue: {
					format,
					filters: { ...filters, cashier: filters.cashier ? "[filtered]" : undefined },
					collections: totals.collected.count,
					refunds: totals.refunds.count,
					forfeitures: totals.forfeitures.count,
				},
			})
			controller.signal.throwIfAborted()
			const stream = createReadStream(path)
			const closeStream = () => stream.destroy()
			response.once("close", closeStream)
			stream.once("close", () => {
				response.off("close", closeStream)
				void this.removeExport(path, directory)
			})
			return new StreamableFile(stream, {
				type: mimeTypes[format],
				disposition: `attachment; filename="${fileName}"`,
			})
		} catch (error) {
			await this.removeExport(path, directory)
			throw error
		} finally {
			response.off("close", onClose)
		}
	}

	private async *exportRows(
		rows: AsyncIterable<SalesReportRow>,
		totals: SalesTotals,
		signal: AbortSignal
	): AsyncGenerator<ExportRow> {
		yield { section: "Collections" }
		for await (const row of rows) {
			signal.throwIfAborted()
			totals.add(row)
			if (row.section === "collection") yield paymentCells(row)
		}
		for (const subtotal of totals.channelSubtotals) {
			yield {
				section: "Channel subtotal",
				channel: subtotal.channel,
				count: String(subtotal.count),
				...moneyCells(subtotal),
			}
		}
		yield {
			section: "Total collected",
			count: String(totals.collected.count),
			...moneyCells(totals.collected),
		}
		yield { section: "Refunds and forfeitures" }
		if (totals.refunds.count + totals.forfeitures.count > 0) {
			for await (const row of rows) {
				signal.throwIfAborted()
				if (row.section !== "collection") yield paymentCells(row)
			}
		}
		yield {
			section: "Refund subtotal",
			count: String(totals.refunds.count),
			...moneyCells(totals.refunds),
		}
		yield {
			section: "Forfeiture subtotal",
			count: String(totals.forfeitures.count),
			...moneyCells(totals.forfeitures),
		}
		// RPT-2: collected, less the refunds and forfeitures settled in this range.
		yield { section: "Net collections", count: String(totals.net.count), ...moneyCells(totals.net) }
	}

	private async removeExport(path: string, directory: string) {
		try {
			await rm(path, { force: true })
			await rmdir(directory)
		} catch {
			this.logger.warn("Could not remove a temporary sales report export")
		}
	}
}
