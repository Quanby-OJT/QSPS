import { DemoCsvSettlementParser } from "./demo-csv.parser"
import { SettlementParseError } from "./settlement-parser"

describe("DemoCsvSettlementParser (RON-287)", () => {
	const parser = new DemoCsvSettlementParser()

	it("reads back what it writes", () => {
		const content = DemoCsvSettlementParser.write({
			providerCode: "demo-gcash",
			settlementDate: "2026-12-05",
			lines: [
				{ providerReference: "GC-261205-AB12CD34", amountCentavos: 151500 },
				{ providerReference: "GC-261205-ZZ99YY88", amountCentavos: 0 },
			],
		})
		expect(parser.parse(content)).toEqual({
			providerCode: "demo-gcash",
			settlementDate: "2026-12-05",
			lines: [
				{ lineNumber: 1, providerReference: "GC-261205-AB12CD34", amountCentavos: 151500 },
				{ lineNumber: 2, providerReference: "GC-261205-ZZ99YY88", amountCentavos: 0 },
			],
		})
	})

	it("accepts a file with no lines, CRLF line ends and a byte order mark", () => {
		const content =
			"﻿# qsps-demo-settlement v1\r\n# provider=demo-maya\r\n# date=2026-12-05\r\ntransaction_number,amount_centavos\r\n"
		expect(parser.parse(content).lines).toEqual([])
	})

	it.each([
		["a file of another kind", "provider,amount\nx,1\n", /first line/],
		[
			"a missing provider",
			"# qsps-demo-settlement v1\n# date=2026-12-05\ntransaction_number,amount_centavos\n",
			/provider/,
		],
		[
			"a missing date",
			"# qsps-demo-settlement v1\n# provider=demo-gcash\ntransaction_number,amount_centavos\n",
			/date/,
		],
		[
			"a wrong header",
			"# qsps-demo-settlement v1\n# provider=demo-gcash\n# date=2026-12-05\nref,amount\n",
			/Line 4: expected the header/,
		],
		[
			"a decimal amount",
			"# qsps-demo-settlement v1\n# provider=demo-gcash\n# date=2026-12-05\ntransaction_number,amount_centavos\nGC-1,15.00\n",
			/Line 5: the amount must be whole centavos/,
		],
		[
			"an extra field",
			"# qsps-demo-settlement v1\n# provider=demo-gcash\n# date=2026-12-05\ntransaction_number,amount_centavos\nGC-1,100,x\n",
			/Line 5: expected 2 fields/,
		],
		[
			"a formula as a reference",
			"# qsps-demo-settlement v1\n# provider=demo-gcash\n# date=2026-12-05\ntransaction_number,amount_centavos\n=cmd(),100\n",
			/not a transaction number/,
		],
	])("refuses %s", (_label, content, message) => {
		expect(() => parser.parse(content)).toThrow(SettlementParseError)
		expect(() => parser.parse(content)).toThrow(message)
	})
})
