import { Injectable } from "@nestjs/common"
import { once } from "node:events"
import { Readable, type Writable } from "node:stream"
import { pipeline } from "node:stream/promises"
import PDFDocument from "pdfkit"

import { buildZip } from "./zip"
import { streamZip } from "./zip-stream"

export type ExportFormat = "csv" | "xlsx" | "pdf"

export interface ExportColumn<T extends Record<string, unknown>> {
	key: keyof T & string
	header: string
}

export interface ExportResult {
	fileName: string
	mimeType: string
	buffer: Buffer
}

@Injectable()
export class ExportService {
	async exportTable<T extends Record<string, unknown>>(options: {
		format: ExportFormat
		fileBaseName: string
		title: string
		header?: string[]
		columns: ExportColumn<T>[]
		rows: T[]
	}): Promise<ExportResult> {
		const { format, fileBaseName, title, header = [], columns, rows } = options

		if (format === "csv") {
			return {
				fileName: `${fileBaseName}.csv`,
				mimeType: "text/csv; charset=utf-8",
				buffer: this.toCsvBuffer(columns, rows, header),
			}
		}

		if (format === "xlsx") {
			return {
				fileName: `${fileBaseName}.xlsx`,
				mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				buffer: this.toXlsxBuffer(title, columns, rows, header),
			}
		}

		return {
			fileName: `${fileBaseName}.pdf`,
			mimeType: "application/pdf",
			buffer: await this.toPdfBuffer(title, columns, rows, header),
		}
	}

	private escapeCell(raw: unknown): string {
		const text = this.toSafeSpreadsheetText(raw)
		if (/[",\r\n]/.test(text)) {
			return `"${text.replace(/"/g, '""')}"`
		}
		return text
	}

	private toCsvBuffer<T extends Record<string, unknown>>(
		columns: ExportColumn<T>[],
		rows: T[],
		header: string[]
	): Buffer {
		const lines: string[] = [
			...header.map(line => this.escapeCell(line)),
			columns.map(col => this.escapeCell(col.header)).join(","),
		]
		for (const row of rows) {
			lines.push(columns.map(col => this.escapeCell(row[col.key])).join(","))
		}

		return Buffer.from(`\uFEFF${lines.join("\r\n")}`, "utf8")
	}

	private toXlsxBuffer<T extends Record<string, unknown>>(
		sheetTitle: string,
		columns: ExportColumn<T>[],
		rows: T[],
		header: string[]
	): Buffer {
		const sheetRowsXml = [
			...header.map((line, index) => this.xlsxRow([this.toSafeSpreadsheetText(line)], index + 1)),
			this.xlsxRow(
				columns.map(column => column.header),
				header.length + 1
			),
			...rows.map((row, index) =>
				this.xlsxRow(
					columns.map(column => this.toSafeSpreadsheetText(row[column.key])),
					header.length + index + 2
				)
			),
		].join("")
		return buildZip([
			...this.xlsxParts(sheetTitle),
			{
				name: "xl/worksheets/sheet1.xml",
				data: Buffer.from(this.worksheetStart + sheetRowsXml + this.worksheetEnd),
			},
		])
	}

	private xmlEscape(value: string): string {
		return value
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&apos;")
	}

	private columnLetter(index: number): string {
		let n = index + 1
		let result = ""
		while (n > 0) {
			const rem = (n - 1) % 26
			result = String.fromCharCode(65 + rem) + result
			n = Math.floor((n - 1) / 26)
		}
		return result
	}

	private xlsxRow(cells: string[], rowNumber: number): string {
		const values = cells
			.map((value, index) => {
				const ref = this.columnLetter(index) + rowNumber
				return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${this.xmlEscape(value)}</t></is></c>`
			})
			.join("")
		return `<row r="${rowNumber}">${values}</row>`
	}

	private readonly worksheetStart =
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
	private readonly worksheetEnd = "</sheetData></worksheet>"

	private xlsxParts(sheetTitle: string) {
		const sanitizedSheetName = sheetTitle.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Export"

		const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`

		const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

		const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${this.xmlEscape(sanitizedSheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`

		const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`

		return [
			{ name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8") },
			{ name: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf8") },
			{ name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf8") },
			{ name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRelsXml, "utf8") },
		]
	}

	private async toPdfBuffer<T extends Record<string, unknown>>(
		title: string,
		columns: ExportColumn<T>[],
		rows: T[],
		header: string[]
	): Promise<Buffer> {
		return new Promise<Buffer>((resolve, reject) => {
			const doc = new PDFDocument({
				size: "A4",
				layout: "landscape",
				margin: 36,
			})
			const chunks: Buffer[] = []
			doc.on("data", (chunk: Buffer) => chunks.push(chunk))
			doc.on("end", () => resolve(Buffer.concat(chunks)))
			doc.on("error", reject)

			const drawRow = this.pdfTable(doc, title, columns, rows.length, header)

			for (const row of rows) {
				drawRow(
					columns.map(c => this.formatCellValue(row[c.key])),
					false
				)
			}

			doc.end()
		})
	}

	private pdfTable<T extends Record<string, unknown>>(
		doc: PDFKit.PDFDocument,
		title: string,
		columns: ExportColumn<T>[],
		rowCount?: number,
		header: string[] = []
	) {
		doc
			.fontSize(15)
			.font("Helvetica-Bold")
			.text(header[0] ?? title)
		for (const line of header.slice(1)) {
			doc.fontSize(10).font("Helvetica").text(line)
		}
		doc
			.fontSize(9)
			.font("Helvetica")
			.fillColor("#555555")
			.text(
				`Generated: ${new Date().toISOString()}${rowCount === undefined ? "" : ` • Total records: ${rowCount}`}`
			)
		doc.moveDown(0.75)

		const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right
		const colWidth = columns.length > 0 ? pageWidth / columns.length : pageWidth
		const rowPadding = 4

		const drawRow = (values: string[], isHeader: boolean) => {
			doc
				.font(isHeader ? "Helvetica-Bold" : "Helvetica")
				.fontSize(8.5)
				.fillColor("#111111")
			const heights = values.map(val =>
				doc.heightOfString(val, { width: Math.max(20, colWidth - rowPadding * 2) })
			)
			const rowHeight = Math.max(18, ...heights) + rowPadding * 2

			if (doc.y + rowHeight > doc.page.height - doc.page.margins.bottom) {
				doc.addPage()
			}

			const startY = doc.y
			if (isHeader) {
				doc
					.save()
					.rect(doc.page.margins.left, startY, pageWidth, rowHeight)
					.fill("#f1f5f9")
					.restore()
			}

			values.forEach((val, idx) => {
				const x = doc.page.margins.left + idx * colWidth + rowPadding
				doc.text(val, x, startY + rowPadding, {
					width: Math.max(20, colWidth - rowPadding * 2),
					align: "left",
				})
			})

			doc
				.moveTo(doc.page.margins.left, startY + rowHeight)
				.lineTo(doc.page.margins.left + pageWidth, startY + rowHeight)
				.strokeColor("#cbd5e1")
				.lineWidth(0.5)
				.stroke()

			doc.y = startY + rowHeight
		}

		drawRow(
			columns.map(c => c.header),
			true
		)
		return drawRow
	}

	/** Write a report without accumulating its rows or file bytes in memory. */
	async writeTable<T extends Record<string, unknown>>(
		options: {
			format: ExportFormat
			title: string
			columns: ExportColumn<T>[]
			rows: AsyncIterable<T>
		},
		destination: Writable
	): Promise<void> {
		const { format, columns, rows, title } = options
		if (format === "pdf") {
			const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36 })
			const output = pipeline(doc, destination)
			const abort = new AbortController()
			// A write failure can arrive while a database batch is being fetched.
			void output.catch(error => abort.abort(error))
			try {
				const drawRow = this.pdfTable(doc, title, columns)
				for await (const row of rows) {
					if (destination.destroyed) await output
					drawRow(
						columns.map(column => this.formatCellValue(row[column.key])),
						false
					)
					if (destination.writableNeedDrain) {
						await once(destination, "drain", { signal: abort.signal })
					}
				}
				doc.end()
				await output
			} catch (error) {
				doc.destroy(error instanceof Error ? error : new Error(String(error)))
				await output.catch(() => undefined)
				throw error
			}
			return
		}

		const content =
			format === "csv"
				? this.csvChunks(columns, rows)
				: streamZip([
						...this.xlsxParts(title).map(({ name, data }) => ({ name, chunks: [data] })),
						{ name: "xl/worksheets/sheet1.xml", chunks: this.xlsxChunks(columns, rows) },
					])
		await pipeline(Readable.from(content), destination)
	}

	private async *csvChunks<T extends Record<string, unknown>>(
		columns: ExportColumn<T>[],
		rows: AsyncIterable<T>
	) {
		yield Buffer.from(`\uFEFF${columns.map(column => this.escapeCell(column.header)).join(",")}`)
		for await (const row of rows) {
			yield Buffer.from(`\r\n${columns.map(column => this.escapeCell(row[column.key])).join(",")}`)
		}
	}

	private async *xlsxChunks<T extends Record<string, unknown>>(
		columns: ExportColumn<T>[],
		rows: AsyncIterable<T>
	) {
		yield Buffer.from(
			this.worksheetStart +
				this.xlsxRow(
					columns.map(column => column.header),
					1
				)
		)
		let rowNumber = 1
		for await (const row of rows) {
			rowNumber++
			if (rowNumber > 1_048_576) throw new Error("Spreadsheet exceeded the Excel row limit")
			yield Buffer.from(
				this.xlsxRow(
					columns.map(column => this.toSafeSpreadsheetText(row[column.key])),
					rowNumber
				)
			)
		}
		yield Buffer.from(this.worksheetEnd)
	}

	/**
	 * Spreadsheet formula injection guard. Names and emails are typed by clients,
	 * so a cell like `=HYPERLINK(...)` would run as a formula when an admin opens
	 * the CSV or XLSX in Excel. A leading quote makes it plain text. PDF is not
	 * affected and keeps the raw value.
	 */
	private toSafeSpreadsheetText(value: unknown): string {
		const text = this.formatCellValue(value)
		// A plain number (a negative amount such as -300.00) is not a formula; keep it numeric.
		if (/^-?\d+(\.\d+)?$/.test(text)) return text
		return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
	}

	private formatCellValue(value: unknown): string {
		if (value === null || value === undefined) return ""
		if (Array.isArray(value)) return value.join(", ")
		if (value instanceof Date) return value.toISOString()
		return String(value)
	}
}
