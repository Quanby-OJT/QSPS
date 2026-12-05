import { DemoCsvSettlementParser } from "./demo-csv.parser"
import type { SettlementParser } from "./settlement-parser"

/**
 * RON-287: the settlement file formats this deployment reads. A real
 * provider's parser (RON-242) is one more entry here.
 */
const PARSERS: readonly SettlementParser[] = [new DemoCsvSettlementParser()]

export function findSettlementParser(code: string): SettlementParser | undefined {
	return PARSERS.find(parser => parser.code === code)
}
