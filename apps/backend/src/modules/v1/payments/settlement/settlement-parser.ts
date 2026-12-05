/**
 * RON-287 (PAY-8): the one interface a settlement file format sits behind,
 * so a real provider's format (RON-242) plugs in next to the demo CSV
 * without touching matching, storage or the report.
 */

/** One settled transaction as the provider's file lists it. */
export interface ParsedSettlementLine {
	/** Position in the file's data rows, from 1. */
	lineNumber: number
	/** The provider's transaction number (our `payments.provider_reference`). */
	providerReference: string
	amountCentavos: number
}

export interface ParsedSettlementFile {
	providerCode: string
	/** The settlement day, YYYY-MM-DD (Asia/Manila). */
	settlementDate: string
	lines: ParsedSettlementLine[]
}

/** A file the parser cannot read. The message names the line where it can. */
export class SettlementParseError extends Error {}

export interface SettlementParser {
	/** e.g. "demo-csv". Stored on every imported batch. */
	readonly code: string
	/** True for parsers of simulated files only; those work only in demo mode. */
	readonly isSimulated: boolean
	/** Read a whole file. Throws SettlementParseError when it is malformed. */
	parse(content: string): ParsedSettlementFile
}
