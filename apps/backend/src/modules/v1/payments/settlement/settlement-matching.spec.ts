import { DemoCsvSettlementParser } from "./demo-csv.parser"
import { generateDemoSettlement } from "./demo-settlement-generator"
import { matchSettlement, type ExpectedPayment } from "./settlement-matching"

const expected: ExpectedPayment[] = [1, 2, 3, 4, 5].map(id => ({
	paymentId: id,
	providerReference: `GC-261205-0000000${id}`,
	amountCentavos: 100000 + id,
	channelCode: "gcash",
	isSimulated: true,
}))

const fileLine = (lineNumber: number, providerReference: string, amountCentavos: number) => ({
	lineNumber,
	providerReference,
	amountCentavos,
})

describe("matchSettlement (RON-287)", () => {
	it("matches a clean file line for line, with equal totals", () => {
		const result = matchSettlement(
			expected.map((payment, index) =>
				fileLine(index + 1, payment.providerReference, payment.amountCentavos)
			),
			expected
		)
		expect(result.lines.every(line => line.status === "matched")).toBe(true)
		expect(result.matchedCount).toBe(5)
		expect(result.mismatchCount).toBe(0)
		expect(result.settledTotalCentavos).toBe(result.expectedTotalCentavos)
	})

	it("flags a wrong amount, an unknown reference, a duplicate and a missing payment", () => {
		const result = matchSettlement(
			[
				fileLine(1, "GC-261205-00000001", 100001),
				fileLine(2, "GC-261205-00000002", 999),
				fileLine(3, "GC-261205-00000003", 100003),
				fileLine(4, "GC-261205-00000003", 100003),
				fileLine(5, "UNKNOWN-1", 500),
				fileLine(6, "GC-261205-00000005", 100005),
			],
			expected
		)
		const byLine = result.lines.map(line => [line.providerReference, line.status])
		expect(byLine).toEqual([
			["GC-261205-00000001", "matched"],
			["GC-261205-00000002", "amount_mismatch"],
			["GC-261205-00000003", "matched"],
			["GC-261205-00000003", "duplicate"],
			["UNKNOWN-1", "unknown_reference"],
			["GC-261205-00000005", "matched"],
			["GC-261205-00000004", "missing_in_file"],
		])
		expect(result.lines[1]).toMatchObject({
			settledAmountCentavos: 999,
			expectedAmountCentavos: 100002,
			paymentId: 2,
			channelCode: "gcash",
		})
		expect(result.lines[6]).toMatchObject({ lineNumber: null, settledAmountCentavos: null })
		expect(result.matchedCount).toBe(3)
		expect(result.mismatchCount).toBe(4)
	})
})

describe("generateDemoSettlement (RON-287)", () => {
	const parser = new DemoCsvSettlementParser()
	const input = {
		providerCode: "demo-gcash",
		settlementDate: "2026-12-05",
		mismatches: { amount: 0, missing: 0, unknown: 0, duplicate: 0 },
	}

	it("writes every payment once when no mismatch is asked for", () => {
		const file = generateDemoSettlement(input, expected)
		const parsed = parser.parse(file.content)
		expect(parsed.providerCode).toBe("demo-gcash")
		expect(matchSettlement(parsed.lines, expected).mismatchCount).toBe(0)
		expect(file.fileName).toBe("demo-gcash-settlement-2026-12-05.csv")
	})

	it("injects exactly the mismatches it reports", () => {
		const file = generateDemoSettlement(
			{ ...input, mismatches: { amount: 1, missing: 1, unknown: 2, duplicate: 1 } },
			expected
		)
		expect(file.injected).toEqual({ amount: 1, missing: 1, unknown: 2, duplicate: 1 })
		const result = matchSettlement(parser.parse(file.content).lines, expected)
		const count = (status: string) => result.lines.filter(line => line.status === status).length
		expect(count("amount_mismatch")).toBe(1)
		expect(count("missing_in_file")).toBe(1)
		expect(count("unknown_reference")).toBe(2)
		expect(count("duplicate")).toBe(1)
		expect(count("matched")).toBe(3)
	})

	it("injects fewer when there are not enough payments", () => {
		const file = generateDemoSettlement(
			{ ...input, mismatches: { amount: 3, missing: 5, unknown: 0, duplicate: 2 } },
			expected.slice(0, 2)
		)
		expect(file.injected).toEqual({ amount: 2, missing: 0, unknown: 0, duplicate: 0 })
	})
})
