import type { SettlementLineStatus } from "@repo/contracts"

import type { ParsedSettlementLine } from "./settlement-parser"

/** A QSPS payment the provider should have settled that day. */
export interface ExpectedPayment {
	paymentId: number
	providerReference: string
	amountCentavos: number
	channelCode: string
	isSimulated: boolean
}

export interface MatchedLine {
	lineNumber: number | null
	providerReference: string
	settledAmountCentavos: number | null
	expectedAmountCentavos: number | null
	paymentId: number | null
	channelCode: string | null
	status: SettlementLineStatus
}

export interface MatchResult {
	lines: MatchedLine[]
	settledTotalCentavos: number
	expectedTotalCentavos: number
	matchedCount: number
	mismatchCount: number
}

/**
 * RON-287: compare a settlement file with the payments QSPS recorded for the
 * same provider and day. Every file line gets a status; every expected
 * payment the file left out becomes a `missing_in_file` line. Pure, so the
 * rules are tested without a database.
 */
export function matchSettlement(
	fileLines: readonly ParsedSettlementLine[],
	expected: readonly ExpectedPayment[]
): MatchResult {
	const byReference = new Map(expected.map(payment => [payment.providerReference, payment]))
	const seen = new Set<string>()
	const lines: MatchedLine[] = []

	for (const line of fileLines) {
		const payment = byReference.get(line.providerReference)
		const base = {
			lineNumber: line.lineNumber,
			providerReference: line.providerReference,
			settledAmountCentavos: line.amountCentavos,
			expectedAmountCentavos: payment?.amountCentavos ?? null,
			paymentId: payment?.paymentId ?? null,
			channelCode: payment?.channelCode ?? null,
		}
		if (seen.has(line.providerReference)) {
			lines.push({ ...base, status: "duplicate" })
			continue
		}
		seen.add(line.providerReference)
		if (!payment) {
			lines.push({ ...base, status: "unknown_reference" })
		} else if (payment.amountCentavos === line.amountCentavos) {
			lines.push({ ...base, status: "matched" })
		} else {
			lines.push({ ...base, status: "amount_mismatch" })
		}
	}

	for (const payment of expected) {
		if (seen.has(payment.providerReference)) continue
		lines.push({
			lineNumber: null,
			providerReference: payment.providerReference,
			settledAmountCentavos: null,
			expectedAmountCentavos: payment.amountCentavos,
			paymentId: payment.paymentId,
			channelCode: payment.channelCode,
			status: "missing_in_file",
		})
	}

	const matchedCount = lines.filter(line => line.status === "matched").length
	return {
		lines,
		settledTotalCentavos: fileLines.reduce((sum, line) => sum + line.amountCentavos, 0),
		expectedTotalCentavos: expected.reduce((sum, payment) => sum + payment.amountCentavos, 0),
		matchedCount,
		mismatchCount: lines.length - matchedCount,
	}
}
