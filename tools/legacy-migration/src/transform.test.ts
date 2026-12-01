import { describe, expect, it } from "vitest"

import { buildStaging } from "./build-staging"
import { codeMappingRecords, parseCodeMap, unmappedCodes } from "./code-map"
import { chunk, toCsv } from "./csv"
import { checkLegacyUrl, checkQspsApiUrl } from "./guard"
import { passes, passRate, rehearsalMarkdown, type BatchCounts } from "./rehearsal-report"
import { mapBookingItem, mapCertificate, mapClient, mapPayment, pesosToCentavos } from "./transform"

// Made-up legacy rows, shaped like fixtures/legacy-sample.sql.
const client = {
	id: "100",
	name: " Sample Client One ",
	email: "Client.One@Example.TEST",
	email_confirmed: "Y",
	mobile: "0917-000-0001",
	birth_date: "1985-06-30",
	sex: "F",
	citizenship: "Filipino",
}
const item = {
	item_id: "5000",
	booking_id: "500",
	reference_number: "OLD-2024-0001",
	client_id: "100",
	booking_status: "DONE",
	booked_at: "2024-05-02 10:15",
	service_code: "pe",
	office_code: "mnl01",
	starts_at: "2024-05-10 09:00",
	ends_at: null,
	amount_pesos: "2300.50",
	item_status: "RELEASED",
}
const payment = {
	id: "9000",
	booking_id: "500",
	reference: "OR-0001001",
	channel: "CASH",
	amount_pesos: "3800.50",
	status: "PAID",
	paid_at: "2024-05-02 10:30",
}
const certificate = {
	id: "7000",
	cert_type: "ICV",
	cert_no: "ICV/MNL/2024/0001",
	issued_at: "2024-05-10 09:30",
	office_code: "MNL01",
	holder_name: "Sample Client One",
	holder_birth_date: "1985-06-30",
	valid_until: null,
	is_revoked: false,
}
const codeMap = parseCodeMap({
	$comment: "ignored",
	location: { mnl01: "mnl" },
	service: { PE: "PHYSICAL-EXAM" },
})

describe("legacy to staging mapping (MIG-5)", () => {
	it("converts peso amounts to whole centavos without floats", () => {
		expect(pesosToCentavos("2300.50")).toBe("230050")
		expect(pesosToCentavos("1500")).toBe("150000")
		expect(pesosToCentavos("0.5")).toBe("50")
		expect(pesosToCentavos("99999999999.99")).toBe("9999999999999")
		expect(pesosToCentavos("-1.00")).toBeNull()
		expect(pesosToCentavos("1,500.00")).toBeNull()
		expect(pesosToCentavos("1.005")).toBeNull()
	})

	it("maps a client: lowercase email, digits-only mobile, gender spelled out, never a password", () => {
		expect(mapClient(client)).toEqual({
			ok: true,
			record: {
				legacy_id: "100",
				name: "Sample Client One",
				email: "client.one@example.test",
				email_verified: "true",
				mobile: "09170000001",
				birth_date: "1985-06-30",
				gender: "Female",
				nationality: "Filipino",
			},
		})
	})

	it("keeps email_verified false without an email, and leaves out a client with no contact", () => {
		const noEmail = mapClient({ ...client, email: null })
		expect(noEmail.ok && noEmail.record.email_verified).toBe("false")
		expect(mapClient({ ...client, email: " ", mobile: null })).toEqual({
			ok: false,
			legacyId: "100",
			reason: "client has neither an email nor a mobile number",
		})
	})

	it("maps a booking item with its statuses, codes in uppercase and the fee in centavos", () => {
		expect(mapBookingItem(item)).toEqual({
			ok: true,
			record: {
				legacy_id: "5000",
				booking_legacy_id: "500",
				reference_number: "OLD-2024-0001",
				client_legacy_id: "100",
				status: "completed",
				booked_at: "2024-05-02 10:15",
				service_code: "PE",
				location_code: "MNL01",
				starts_at: "2024-05-10 09:00",
				ends_at: "",
				fee_centavos: "230050",
				item_status: "issued",
			},
		})
		const noItemStatus = mapBookingItem({ ...item, item_status: null })
		expect(noItemStatus.ok && noItemStatus.record.item_status).toBe("")
	})

	it.each([
		[{ booking_status: "ARCHIVED" }, 'unknown booking status "ARCHIVED"'],
		[{ item_status: "LOST" }, 'unknown item status "LOST"'],
		[{ amount_pesos: "abc" }, 'amount "abc" is not a peso amount'],
	])("never guesses a booking item: %o", (change, reason) => {
		expect(mapBookingItem({ ...item, ...change })).toEqual({ ok: false, legacyId: "5000", reason })
	})

	it("maps a payment, keeping an unknown channel as written", () => {
		expect(mapPayment({ ...payment, channel: "CHEQUE" })).toEqual({
			ok: true,
			record: {
				legacy_id: "9000",
				booking_legacy_id: "500",
				reference: "OR-0001001",
				channel: "cheque",
				amount_centavos: "380050",
				status: "succeeded",
				paid_at: "2024-05-02 10:30",
			},
		})
		expect(mapPayment({ ...payment, status: "VOID" })).toMatchObject({ ok: false })
	})

	it("maps a certificate as a legacy document, dropping a midnight time and keeping revocation", () => {
		expect(mapCertificate(certificate)).toEqual({
			ok: true,
			record: {
				legacy_id: "7000",
				document_type: "icv-record",
				document_number: "ICV/MNL/2024/0001",
				issued_at: "2024-05-10 09:30",
				location_code: "MNL01",
				status: "valid",
				valid_until: "",
				holder_name: "Sample Client One",
				holder_birth_date: "1985-06-30",
			},
		})
		const revoked = mapCertificate({
			...certificate,
			issued_at: "2019-03-14 00:00",
			is_revoked: true,
		})
		expect(revoked.ok && [revoked.record.issued_at, revoked.record.status]).toEqual([
			"2019-03-14",
			"revoked",
		])
		expect(mapCertificate({ ...certificate, cert_type: "HC" })).toEqual({
			ok: false,
			legacyId: "7000",
			reason: 'certificate type "HC" has no QSPS document type',
		})
	})
})

describe("code map (MIG-5)", () => {
	it("reads codes in uppercase and writes them as code_mappings records", () => {
		expect(codeMappingRecords(codeMap)).toEqual([
			{ kind: "location", legacy_code: "MNL01", qsps_code: "MNL" },
			{ kind: "service", legacy_code: "PE", qsps_code: "PHYSICAL-EXAM" },
		])
	})

	it("refuses a malformed map", () => {
		expect(() => parseCodeMap({ location: [], service: {} })).toThrow(
			'"location" must be an object'
		)
		expect(() => parseCodeMap({ location: { A: "" }, service: {} })).toThrow(
			'location "A" needs a QSPS code'
		)
	})

	it("lists legacy codes the map does not cover, once each", () => {
		expect(
			unmappedCodes(codeMap, { location: ["MNL01", "XYZ99", "XYZ99"], service: ["PE", "SAN"] })
		).toEqual([
			{ kind: "location", code: "XYZ99" },
			{ kind: "service", code: "SAN" },
		])
	})
})

describe("buildStaging (MIG-5)", () => {
	it("splits mapped records from unmapped ones and reports missing codes", () => {
		const staging = buildStaging(
			{
				clients: [client, { ...client, id: "102", email: null, mobile: null }],
				bookingItems: [
					item,
					{ ...item, item_id: "5004", office_code: "XYZ99", booking_status: "PAID" },
				],
				payments: [payment],
				certificates: [certificate, { ...certificate, id: "7003", cert_type: "HC" }],
			},
			codeMap
		)
		expect(staging.records.users.map(r => r.legacy_id)).toEqual(["100"])
		expect(staging.records.bookings.map(r => r.legacy_id)).toEqual(["5000", "5004"])
		expect(staging.records.payments).toHaveLength(1)
		expect(staging.records.documents.map(r => r.legacy_id)).toEqual(["7000"])
		expect(staging.records.code_mappings).toHaveLength(2)
		expect(staging.unmapped).toEqual([
			{
				entity: "users",
				legacy_id: "102",
				reason: "client has neither an email nor a mobile number",
			},
			{
				entity: "documents",
				legacy_id: "7003",
				reason: 'certificate type "HC" has no QSPS document type',
			},
		])
		expect(staging.missingCodes).toEqual([{ kind: "location", code: "XYZ99" }])
	})
})

describe("CSV output (MIG-5)", () => {
	it("writes RFC 4180 CSV with a header, quoting only when needed", () => {
		expect(
			toCsv(
				["a", "b"],
				[
					{ a: "plain", b: 'has "quotes", commas' },
					{ a: " padded", b: "line\nbreak" },
				]
			)
		).toBe('a,b\nplain,"has ""quotes"", commas"\n" padded","line\nbreak"\n')
		expect(toCsv(["a"], [{}])).toBe("a\n\n")
	})

	it("splits into files of at most 5,000 records", () => {
		expect(chunk([], 2)).toEqual([[]])
		expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]])
	})
})

describe("safety checks (MIG-5)", () => {
	it("reads only a restored copy on this machine or a listed host, never QSPS", () => {
		expect(checkLegacyUrl("postgres://postgres@localhost:5432/legacy_restore")).toMatchObject({
			ok: true,
		})
		expect(
			checkLegacyUrl("postgres://u@restore.internal/legacy_restore", ["restore.internal"]).ok
		).toBe(true)
		expect(checkLegacyUrl("postgres://u@db.oldvendor.example/legacy").problem).toContain(
			"not this machine"
		)
		expect(checkLegacyUrl("postgres://postgres@localhost:5432/qsps_mig4").problem).toContain(
			"looks like a QSPS"
		)
		expect(checkLegacyUrl("postgres://postgres@localhost:5432/postgres").ok).toBe(false)
		expect(checkLegacyUrl("not a url").ok).toBe(false)
	})

	it("rehearses only against a local or staging QSPS", () => {
		expect(checkQspsApiUrl("http://localhost:3000/api/v1").ok).toBe(true)
		expect(checkQspsApiUrl("https://qsps-staging.example.gov.ph/api/v1").ok).toBe(true)
		expect(checkQspsApiUrl("https://qsps.example.gov.ph/api/v1").ok).toBe(false)
		expect(checkQspsApiUrl("").ok).toBe(false)
	})
})

describe("rehearsal report (MIG-5)", () => {
	const batch = (overrides: Partial<BatchCounts> = {}): BatchCounts => ({
		id: 1,
		entity: "users",
		mode: "dry-run",
		status: "validated",
		sourceCount: 50,
		validCount: 49,
		invalidCount: 1,
		duplicateCount: 0,
		reviewCount: 0,
		importedCount: 0,
		skippedCount: 0,
		error: null,
		...overrides,
	})

	it("measures valid records for a dry-run and imported plus skipped for a commit", () => {
		expect(passRate(batch())).toBe(0.98)
		expect(passRate(batch({ mode: "commit", importedCount: 40, skippedCount: 5 }))).toBe(0.9)
		expect(passRate(batch({ sourceCount: 0, validCount: 0 }))).toBe(1)
		expect(passes(batch(), 0.98)).toBe(true)
		expect(passes(batch(), 0.99)).toBe(false)
		expect(passes(batch({ status: "failed" }), 0.5)).toBe(false)
	})

	it("writes the summary with run time, results and a blank sign-off line per file", () => {
		const markdown = rehearsalMarkdown({
			startedAt: "2026-12-01T06:00:00.000Z",
			totalMs: 12_340,
			threshold: 0.98,
			mode: "dry-run",
			apiHost: "localhost:3000",
			results: [
				{ file: "staging/1-users.csv", entity: "users", batch: batch(), durationMs: 1500 },
				{
					file: "staging/3-bookings.csv",
					entity: "bookings",
					batch: batch({ id: 2, entity: "bookings", validCount: 10, invalidCount: 40 }),
					durationMs: 900,
				},
			],
		})
		expect(markdown).toContain("- Run time: 12.3 s")
		expect(markdown).toContain(
			"| staging/1-users.csv | users | #1 | 50 | 49 | 1 | 0 | 0 | 98.0% | PASS | 1.5 s |"
		)
		expect(markdown).toContain("| 20.0% | BELOW THRESHOLD |")
		expect(markdown).toContain("- Result: at least one file below the threshold")
		expect(markdown).toContain("| bookings (staging/3-bookings.csv) | | | |")
	})
})
