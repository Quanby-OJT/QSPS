import {
	classifyRecords,
	fileFormatOf,
	importedChecksum,
	parseCsvRows,
	parseStagingFile,
	validateLocation,
	validateService,
	type LiveIndex,
} from "./import-rules"

const noLive: LiveIndex = { legacyIds: new Set(), codes: new Set(), serviceNames: new Set() }
const categories = new Map([["sanitation", 3]])

describe("import rules (MIG-1)", () => {
	it("accepts .csv and .jsonl files only", () => {
		expect(fileFormatOf("locations.CSV")).toBe("csv")
		expect(fileFormatOf("services.jsonl")).toBe("jsonl")
		expect(fileFormatOf("data.xlsx")).toBeNull()
	})

	it("reads quoted CSV fields, doubled quotes, line breaks inside quotes and CRLF", () => {
		const rows = parseCsvRows('a,b\r\n"x, y","say ""hi"""\r\n"line1\nline2",z\r\n')
		expect(rows).toEqual([
			["a", "b"],
			["x, y", 'say "hi"'],
			["line1\nline2", "z"],
		])
	})

	it("names CSV columns from the header, ignoring a BOM and case", () => {
		const { records } = parseStagingFile("\uFEFFLegacy_ID,Code\nL1,mnl\n\nL2,ceb", "csv")
		expect(records.map(r => r.raw)).toEqual([
			{ legacy_id: "L1", code: "mnl" },
			{ legacy_id: "L2", code: "ceb" },
		])
	})

	it("flags a CSV row with more values than columns", () => {
		const { records } = parseStagingFile("legacy_id,code\nL1,A,extra", "csv")
		expect(records[0]!.parseError).toMatch(/3 values/)
	})

	it("refuses a header with a blank column name", () => {
		expect(parseStagingFile("legacy_id,,code\nL1,x,A", "csv").error).toMatch(/needs a name/)
	})

	it("reads JSON Lines and flags lines that are not objects", () => {
		const { records } = parseStagingFile('{"legacy_id":"L1"}\nnot json\n[1,2]\n', "jsonl")
		expect(records).toHaveLength(3)
		expect(records[0]!.parseError).toBeUndefined()
		expect(records[1]!.parseError).toMatch(/not valid JSON/)
		expect(records[2]!.parseError).toMatch(/not a JSON object/)
	})

	it("normalises a location and defaults is_active to true", () => {
		const checked = validateLocation({
			legacy_id: " L1 ",
			code: "mnl",
			name: "Manila",
			address: "Port Area",
			region: "NCR",
		})
		expect(checked).toEqual({
			ok: true,
			value: {
				legacyId: "L1",
				code: "MNL",
				name: "Manila",
				address: "Port Area",
				region: "NCR",
				isActive: true,
			},
		})
		expect(
			validateLocation({ legacy_id: "L1", code: "A", name: "", address: "x", region: "y" })
		).toEqual({
			ok: false,
			error: "name is required",
		})
		expect(
			validateLocation({
				legacy_id: "L1",
				code: "A",
				name: "n",
				address: "x",
				region: "y",
				is_active: "maybe",
			})
		).toEqual({ ok: false, error: "is_active must be true or false" })
	})

	it("checks a service's category and fee", () => {
		const base = {
			legacy_id: "S1",
			category_code: "Sanitation",
			code: "sp",
			name: "Sanitary Permit",
		}
		expect(
			validateService({ ...base, fee_centavos: "15000", requires_approval: "yes" }, categories)
		).toEqual({
			ok: true,
			value: {
				legacyId: "S1",
				serviceCategoryId: 3,
				code: "SP",
				name: "Sanitary Permit",
				feeCentavos: 15000,
				requiresApproval: true,
				isActive: true,
			},
		})
		expect(
			validateService({ ...base, category_code: "nope", fee_centavos: "1" }, categories)
		).toEqual({
			ok: false,
			error: 'Unknown category_code "nope"',
		})
		expect(validateService({ ...base, fee_centavos: "150.50" }, categories)).toMatchObject({
			ok: false,
		})
	})

	it("marks repeated legacy ids, repeated codes and live clashes", () => {
		const row = (legacy_id: string, code: string) => ({
			raw: { legacy_id, code, name: `N ${code}`, address: "a", region: "r" },
		})
		const live: LiveIndex = {
			legacyIds: new Set(["L9"]),
			codes: new Set(["TAKEN", "OLD"]),
			serviceNames: new Set(),
		}
		const rows = classifyRecords(
			"locations",
			[
				row("L1", "A"),
				row("L1", "B"),
				row("L2", "a"),
				row("L3", "TAKEN"),
				row("L9", "OLD"),
				{ raw: {}, parseError: "bad" },
			],
			live,
			categories
		)
		expect(rows.map(r => [r.rowNumber, r.status])).toEqual([
			[1, "valid"],
			[2, "duplicate"],
			[3, "invalid"],
			[4, "invalid"],
			[5, "valid"],
			[6, "invalid"],
		])
		expect(rows[1]!.error).toBe("Same legacy_id as row 1")
		expect(rows[2]!.error).toBe('Code "A" is also used by row 1')
		expect(rows[3]!.error).toMatch(/existing location/)
	})

	it("refuses two services with the same name in one category", () => {
		const service = (legacy_id: string, code: string) => ({
			raw: { legacy_id, category_code: "sanitation", code, name: "Permit", fee_centavos: "0" },
		})
		const rows = classifyRecords(
			"services",
			[service("S1", "A"), service("S2", "B")],
			noLive,
			categories
		)
		expect(rows[1]).toMatchObject({ status: "invalid" })
		expect(rows[1]!.error).toMatch(/also in row 1/)
	})

	it("gives the same checksum for the same rows and a different one for another order", () => {
		const a = { legacy_id: "1" }
		const b = { legacy_id: "2" }
		expect(importedChecksum([a, b])).toBe(importedChecksum([a, b]))
		expect(importedChecksum([a, b])).not.toBe(importedChecksum([b, a]))
	})
})
