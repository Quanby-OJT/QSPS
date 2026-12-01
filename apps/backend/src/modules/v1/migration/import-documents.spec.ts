import {
	calendarDate,
	classifyLegacyRecords,
	documentNumberKey,
	validateLegacyDocument,
	validateRecord,
	type LegacyIndex,
	type LiveIndex,
} from "./import-rules"

const legacy: LegacyIndex = {
	serviceIdByCode: new Map(),
	locationIdByCode: new Map([["MNL", 3]]),
	mappings: new Map([["location:OLD-MNL", 3]]),
	serviceIdByLegacyCode: new Map(),
	locationIdByLegacyCode: new Map([["OLD-MNL", 3]]),
	userIdByLegacyId: new Map(),
	bookingIdByLegacyId: new Map(),
	bookingLegacyIdByReference: new Map(),
	paymentLegacyIds: new Set(),
	paymentReferences: new Set(),
	documentTypes: new Set(["icv-record", "sanitary-permit"]),
	documentLegacyIds: new Set(["D-OLD"]),
	documentLegacyIdByNumber: new Map<string, string | null>([
		["icv-record:ICV-MNL-2026-000001", null],
		["icv-record:BOQ-2019-0001", "D-OLD"],
	]),
}
const live: LiveIndex = { legacyIds: new Set(), codes: new Set(), serviceNames: new Set(), legacy }
const now = new Date("2026-12-01T04:00:00Z")

/** A made-up legacy document; no real BOQ data (MIG-4 is dry-run with test data only). */
const row = (overrides: Record<string, string> = {}) => ({
	legacy_id: "D-1",
	document_type: "ICV-Record",
	document_number: "BOQ/2019/0042",
	issued_at: "2019-03-14",
	location_code: "old-mnl",
	status: "",
	valid_until: "",
	holder_name: "Test Holder One",
	holder_birth_date: "1985-06-30",
	...overrides,
})

describe("legacy issued documents import rules (MIG-4)", () => {
	it("reads a legacy document, keeping its number and resolving the office through the mappings", () => {
		const checked = validateLegacyDocument(row(), legacy, now)
		expect(checked).toEqual({
			ok: true,
			value: {
				legacyId: "D-1",
				documentType: "icv-record",
				documentNumber: "BOQ/2019/0042",
				// A date alone is midnight in Manila.
				issuedAt: new Date("2019-03-13T16:00:00.000Z"),
				locationId: 3,
				status: "valid",
				validUntil: null,
				holderName: "Test Holder One",
				holderBirthDate: "1985-06-30",
			},
		})
	})

	it("accepts a date and time, a revoked status, a validity end and a missing birth date", () => {
		const checked = validateLegacyDocument(
			row({
				issued_at: "2020-01-02 09:30",
				status: "REVOKED",
				valid_until: "2025-01-02",
				holder_birth_date: "",
			}),
			legacy,
			now
		)
		expect(checked).toMatchObject({
			ok: true,
			value: {
				issuedAt: new Date("2020-01-02T01:30:00.000Z"),
				status: "revoked",
				validUntil: "2025-01-02",
				holderBirthDate: null,
			},
		})
	})

	it.each([
		[{ document_type: "old-certificate" }, 'Unknown document_type "old-certificate"'],
		[{ location_code: "OLD-XYZ" }, 'Unknown location_code "OLD-XYZ"'],
		[{ issued_at: "14/03/2019" }, "issued_at must be a date"],
		[{ issued_at: "2027-01-01" }, "issued_at cannot be in the future"],
		[{ status: "superseded" }, "status must be one of valid, revoked"],
		[{ valid_until: "2019-02-30" }, "valid_until must be a date"],
		[{ valid_until: "2019-03-13" }, "valid_until cannot be before the issue date"],
		[{ holder_name: "" }, "holder_name is required"],
		[{ holder_birth_date: "2030-01-01" }, "holder_birth_date must be a past date"],
		[{ document_number: "" }, "document_number is required"],
	])("refuses %o", (overrides, error) => {
		const checked = validateLegacyDocument(row(overrides), legacy, now)
		expect(checked.ok).toBe(false)
		if (!checked.ok) expect(checked.error).toContain(error)
	})

	it("routes a documents record through validateRecord", () => {
		const checked = validateRecord("documents", row(), new Map(), live, now)
		expect(checked.ok && checked.value.entity).toBe("documents")
	})

	it("marks duplicates, numbers clashing in the file or in QSPS, and skips what is already imported", () => {
		const rows = classifyLegacyRecords(
			"documents",
			[
				{ raw: row() },
				{ raw: row() },
				{ raw: row({ legacy_id: "D-2", document_number: "boq/2019/0042" }) },
				{ raw: row({ legacy_id: "D-3", document_number: "ICV-MNL-2026-000001" }) },
				{ raw: row({ legacy_id: "D-OLD", document_number: "BOQ-2019-0001" }) },
				// The same number is fine for another document type.
				{ raw: row({ legacy_id: "D-4", document_type: "sanitary-permit" }) },
			],
			live
		)
		expect(rows.map(r => [r.legacyId, r.status, r.error])).toEqual([
			["D-1", "valid", null],
			["D-1", "duplicate", "Same legacy_id as row 1"],
			["D-2", "invalid", "document_type and document_number are also used by row 1"],
			[
				"D-3",
				"invalid",
				"document_number is already used by another document of this type in QSPS",
			],
			["D-OLD", "valid", null],
			["D-4", "valid", null],
		])
	})

	it("keys document numbers by type, ignoring case and outer spaces", () => {
		expect(documentNumberKey("icv-record", " boq/2019/0042 ")).toBe("icv-record:BOQ/2019/0042")
	})

	it("accepts only real calendar dates", () => {
		expect(calendarDate("2024-02-29")).toBe("2024-02-29")
		expect(calendarDate("2023-02-29")).toBeNull()
		expect(calendarDate("2023-2-1")).toBeNull()
	})
})
