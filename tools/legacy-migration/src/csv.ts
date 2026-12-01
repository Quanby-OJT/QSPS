import { createHash } from "node:crypto"

/** One RFC 4180 field: quoted when it holds a comma, quote, line break or outer space. */
function field(value: string): string {
	return /[",\r\n]|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** A CSV file the importer reads (docs/migration/README.md "File rules"): header row, LF endings. */
export function toCsv(
	columns: readonly string[],
	records: readonly Readonly<Partial<Record<string, string>>>[]
): string {
	const lines = [columns.map(field).join(",")]
	for (const record of records)
		lines.push(columns.map(column => field(record[column] ?? "")).join(","))
	return `${lines.join("\n")}\n`
}

export function sha256Hex(data: string | Uint8Array): string {
	return createHash("sha256").update(data).digest("hex")
}

/** The importer accepts at most this many records per file (MIG-1). */
export const MAX_RECORDS_PER_FILE = 5000

/** Splits records into files the importer accepts; one part when they fit. */
export function chunk<T>(items: readonly T[], size = MAX_RECORDS_PER_FILE): T[][] {
	if (items.length === 0) return [[]]
	const parts: T[][] = []
	for (let i = 0; i < items.length; i += size) parts.push(items.slice(i, i + size))
	return parts
}
