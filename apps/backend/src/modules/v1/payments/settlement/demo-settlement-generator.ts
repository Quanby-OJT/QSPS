import type { DemoSettlementFile, GenerateDemoSettlement } from "@repo/contracts"

import { DEMO_CSV_PARSER_CODE, DemoCsvSettlementParser } from "./demo-csv.parser"
import type { ExpectedPayment } from "./settlement-matching"

/** What a demo mismatch adds to a wrongly settled amount: one peso. */
const AMOUNT_SKEW_CENTAVOS = 100

/**
 * RON-287: the settlement file a demo gateway would send for one day, built
 * from the demo payments QSPS recorded, with the requested mismatches
 * injected in a fixed order so the outcome is predictable:
 * the first lines get a wrong amount, the next are left out, the next are
 * listed twice, and unknown transaction numbers are added at the end.
 * Fewer than requested are injected when there are not enough payments.
 */
export function generateDemoSettlement(
	input: GenerateDemoSettlement,
	payments: readonly ExpectedPayment[]
): DemoSettlementFile {
	const { amount, missing, duplicate, unknown } = input.mismatches
	const ordered = [...payments].sort((a, b) => a.paymentId - b.paymentId)
	const lines = ordered.map(payment => ({
		providerReference: payment.providerReference,
		amountCentavos: payment.amountCentavos,
	}))

	const amountCount = Math.min(amount, lines.length)
	for (let index = 0; index < amountCount; index += 1) {
		const line = lines[index]
		if (line) line.amountCentavos += AMOUNT_SKEW_CENTAVOS
	}
	const missingCount = Math.min(missing, lines.length - amountCount)
	const kept = [...lines.slice(0, amountCount), ...lines.slice(amountCount + missingCount)]
	const duplicateFrom = lines.slice(amountCount + missingCount)
	const duplicateCount = Math.min(duplicate, duplicateFrom.length)
	const duplicates = duplicateFrom.slice(0, duplicateCount).map(line => ({ ...line }))
	const day = input.settlementDate.replace(/-/g, "")
	const unknowns = Array.from({ length: unknown }, (_, index) => ({
		providerReference: `UNKNOWN-${day}-${String(index + 1).padStart(4, "0")}`,
		amountCentavos: 50000,
	}))

	return {
		parserCode: DEMO_CSV_PARSER_CODE,
		fileName: `${input.providerCode}-settlement-${input.settlementDate}.csv`,
		content: DemoCsvSettlementParser.write({
			providerCode: input.providerCode,
			settlementDate: input.settlementDate,
			lines: [...kept, ...duplicates, ...unknowns],
		}),
		paymentCount: payments.length,
		injected: {
			amount: amountCount,
			missing: missingCount,
			duplicate: duplicateCount,
			unknown,
		},
	}
}
