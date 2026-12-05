import {
	SettlementParseError,
	type ParsedSettlementFile,
	type ParsedSettlementLine,
	type SettlementParser,
} from "./settlement-parser"

export const DEMO_CSV_PARSER_CODE = "demo-csv"
const MAGIC = "# qsps-demo-settlement v1"
export const DEMO_CSV_HEADER = "transaction_number,amount_centavos"
const DAY = /^\d{4}-\d{2}-\d{2}$/
const REFERENCE = /^[A-Za-z0-9-]{1,64}$/

/**
 * RON-287: the demo settlement file the demo generator writes.
 *
 *     # qsps-demo-settlement v1
 *     # provider=demo-gcash
 *     # date=2026-12-05
 *     transaction_number,amount_centavos
 *     GC-261205-AB12CD34,151500
 *
 * No quoting: neither field can contain a comma.
 */
export class DemoCsvSettlementParser implements SettlementParser {
	readonly code = DEMO_CSV_PARSER_CODE
	readonly isSimulated = true

	parse(content: string): ParsedSettlementFile {
		const rows = content
			.replace(/^﻿/, "")
			.split(/\r?\n/)
			.map(row => row.trim())
		const meta = new Map<string, string>()
		let headerSeen = false
		let dataRow = 0
		const lines: ParsedSettlementLine[] = []

		if (rows[0] !== MAGIC) {
			throw new SettlementParseError(
				`Not a demo settlement file: the first line must be "${MAGIC}"`
			)
		}
		rows.forEach((row, index) => {
			const fileLine = index + 1
			if (index === 0 || row === "") return
			if (row.startsWith("#")) {
				if (headerSeen) {
					throw new SettlementParseError(`Line ${fileLine}: comments must come before the header`)
				}
				const match = /^#\s*([a-z_]+)=(.*)$/.exec(row)
				if (match?.[1]) meta.set(match[1], (match[2] ?? "").trim())
				return
			}
			if (!headerSeen) {
				if (row.toLowerCase() !== DEMO_CSV_HEADER) {
					throw new SettlementParseError(
						`Line ${fileLine}: expected the header "${DEMO_CSV_HEADER}"`
					)
				}
				headerSeen = true
				return
			}
			const fields = row.split(",").map(field => field.trim())
			if (fields.length !== 2) {
				throw new SettlementParseError(
					`Line ${fileLine}: expected 2 fields, found ${fields.length}`
				)
			}
			const [reference = "", amount = ""] = fields
			if (!REFERENCE.test(reference)) {
				throw new SettlementParseError(
					`Line ${fileLine}: "${reference}" is not a transaction number`
				)
			}
			if (!/^\d{1,9}$/.test(amount)) {
				throw new SettlementParseError(
					`Line ${fileLine}: the amount must be whole centavos, found "${amount}"`
				)
			}
			dataRow += 1
			lines.push({
				lineNumber: dataRow,
				providerReference: reference,
				amountCentavos: Number(amount),
			})
		})

		const providerCode = meta.get("provider") ?? ""
		const settlementDate = meta.get("date") ?? ""
		if (!/^[a-z0-9-]{1,64}$/.test(providerCode)) {
			throw new SettlementParseError('The file has no "# provider=..." line')
		}
		if (!DAY.test(settlementDate)) {
			throw new SettlementParseError('The file has no "# date=YYYY-MM-DD" line')
		}
		if (!headerSeen) {
			throw new SettlementParseError(`The file has no "${DEMO_CSV_HEADER}" header`)
		}
		return { providerCode, settlementDate, lines }
	}

	/** Write a file this parser reads back. Used by the demo generator. */
	static write(file: {
		providerCode: string
		settlementDate: string
		lines: { providerReference: string; amountCentavos: number }[]
	}): string {
		return [
			MAGIC,
			`# provider=${file.providerCode}`,
			`# date=${file.settlementDate}`,
			DEMO_CSV_HEADER,
			...file.lines.map(line => `${line.providerReference},${line.amountCentavos}`),
			"",
		].join("\n")
	}
}
