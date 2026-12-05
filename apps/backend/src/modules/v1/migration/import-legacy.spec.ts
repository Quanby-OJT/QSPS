import {
	classifyLegacyRecords,
	IMPORT_LEGACY_REFERENCE_PATTERN,
	IMPORT_NEW_REFERENCE_PATTERN,
	parseLegacyDateTime,
	reconcilePaymentTotals,
	totalsByManilaDay,
	validateBookingItem,
	validateCodeMapping,
	validatePayment,
	type LegacyIndex,
	type LiveIndex,
} from "./import-rules"

const legacy: LegacyIndex = {
	serviceIdByCode: new Map([["YF-VAX", 7]]),
	locationIdByCode: new Map([["MNL", 3]]),
	mappings: new Map([["service:OLD-YF", 7]]),
	serviceIdByLegacyCode: new Map([["OLD-YF", 7]]),
	locationIdByLegacyCode: new Map([["L-MNL", 3]]),
	userIdByLegacyId: new Map([["U-1", "user-1"]]),
	bookingIdByLegacyId: new Map([["B-1", 11]]),
	bookingLegacyIdByReference: new Map<string, string | null>([["QSPS-260101-AAAAAA", null]]),
	paymentLegacyIds: new Set(["P-9"]),
	paymentReferences: new Set(["OR-9"]),
}
const live: LiveIndex = { legacyIds: new Set(), codes: new Set(), serviceNames: new Set(), legacy }
const now = new Date("2026-11-30T08:00:00Z")

const item = (overrides: Record<string, string> = {}) => ({
	legacy_id: "I-1",
	booking_legacy_id: "B-2",
	reference_number: "OLD-0001",
	client_legacy_id: "U-1",
	status: "completed",
	booked_at: "2025-03-01 09:00",
	service_code: "old-yf",
	location_code: "L-MNL",
	starts_at: "2025-03-10 09:00",
	fee_centavos: "150000",
	...overrides,
})

describe("legacy bookings and payments import rules (MIG-3)", () => {
	it("reads Manila local times and refuses impossible dates", () => {
		expect(parseLegacyDateTime("2025-03-10 09:00")?.toISOString()).toBe("2025-03-10T01:00:00.000Z")
		expect(parseLegacyDateTime("2025-02-30 09:00")).toBeNull()
		expect(parseLegacyDateTime("10/03/2025")).toBeNull()
	})

	it("maps a legacy code only to an existing QSPS code", () => {
		expect(
			validateCodeMapping({ kind: "service", legacy_code: "x1", qsps_code: "yf-vax" }, legacy)
		).toEqual({ ok: true, value: { kind: "service", legacyCode: "X1", targetId: 7 } })
		expect(
			validateCodeMapping({ kind: "service", legacy_code: "x1", qsps_code: "nope" }, legacy).ok
		).toBe(false)
	})

	it("resolves the client, service and location, and names a missing reference", () => {
		const checked = validateBookingItem(item(), legacy, now)
		expect(checked).toMatchObject({
			ok: true,
			value: { clientId: "user-1", serviceId: 7, locationId: 3, itemStatus: "issued" },
		})
		expect(validateBookingItem(item({ client_legacy_id: "U-404" }), legacy, now)).toEqual({
			ok: false,
			error: 'Unknown client_legacy_id "U-404": import the client account first',
		})
		expect(validateBookingItem(item({ location_code: "CEB" }), legacy, now)).toMatchObject({
			ok: false,
			error: expect.stringContaining('Unknown location_code "CEB"'),
		})
	})

	// Integration: an imported reference must pass the API's Reference Number check,
	// or every response carrying the booking fails validation (500).
	it.each(["BOQ-2024-0001", "DEMO-BOQ-2022-0001", "OR/2019/0042", "QSPS-260101-AAAAAA"])(
		"accepts the reference %s",
		referenceNumber => {
			expect(validateBookingItem(item({ reference_number: referenceNumber }), legacy, now).ok).toBe(
				true
			)
		}
	)

	it.each(["BOQ 2024 0001", "12345", "-BOQ-1", "QSPS-2611-AB12CD"])(
		"refuses the reference %j",
		referenceNumber => {
			expect(
				validateBookingItem(item({ reference_number: referenceNumber }), legacy, now)
			).toMatchObject({ ok: false, error: expect.stringContaining("reference_number must be") })
		}
	)

	it("uses the same Reference Number rule as the API contract", () => {
		const contract = jest.requireActual<{
			REFERENCE_NUMBER_PATTERN: RegExp
			LEGACY_REFERENCE_NUMBER_PATTERN: RegExp
		}>("../../../../../../packages/contracts/src/modules/v1/bookings/bookings.schema")
		expect(IMPORT_NEW_REFERENCE_PATTERN.source).toBe(contract.REFERENCE_NUMBER_PATTERN.source)
		expect(IMPORT_LEGACY_REFERENCE_PATTERN.source).toBe(
			contract.LEGACY_REFERENCE_NUMBER_PATTERN.source
		)
		expect(IMPORT_LEGACY_REFERENCE_PATTERN.flags).toBe(
			contract.LEGACY_REFERENCE_NUMBER_PATTERN.flags
		)
	})

	it("imports a paid booking only when it is in the future", () => {
		expect(validateBookingItem(item({ status: "paid" }), legacy, now).ok).toBe(false)
		expect(
			validateBookingItem(item({ status: "paid", starts_at: "2026-12-20 09:00" }), legacy, now).ok
		).toBe(true)
	})

	it("keeps the rows of one booking consistent and its reference unique", () => {
		const rows = classifyLegacyRecords(
			"bookings",
			[
				{ raw: item() },
				{ raw: item({ legacy_id: "I-2", status: "cancelled" }) },
				{ raw: item({ legacy_id: "I-3", booking_legacy_id: "B-3" }) },
				{
					raw: item({
						legacy_id: "I-4",
						booking_legacy_id: "B-4",
						reference_number: "QSPS-260101-AAAAAA",
					}),
				},
			],
			live
		)
		expect(rows.map(row => row.status)).toEqual(["valid", "invalid", "invalid", "invalid"])
		expect(rows[1]!.error).toContain("different reference_number, client, status or booked_at")
		expect(rows[2]!.error).toBe("reference_number is also used by booking B-2 in this file")
		expect(rows[3]!.error).toBe("reference_number is already used by another booking in QSPS")
	})

	it("needs the booking imported first and a reference never used before", () => {
		const payment = {
			legacy_id: "P-1",
			booking_legacy_id: "B-1",
			reference: "OR-1",
			channel: "Cash",
			amount_centavos: "150000",
			paid_at: "2025-03-01 09:05",
		}
		expect(validatePayment(payment, legacy)).toMatchObject({
			ok: true,
			value: { channelCode: "cash", status: "succeeded" },
		})
		expect(validatePayment({ ...payment, booking_legacy_id: "B-404" }, legacy).ok).toBe(false)
		const rows = classifyLegacyRecords(
			"payments",
			[
				{ raw: payment },
				{ raw: { ...payment, legacy_id: "P-2" } },
				{ raw: { ...payment, legacy_id: "P-3", reference: "OR-9" } },
			],
			live
		)
		expect(rows.map(row => row.error)).toEqual([
			null,
			"reference is also used by row 1",
			"reference is already used by an imported payment",
		])
	})

	it("compares payment counts and amounts per Manila day", () => {
		const at = (value: string) => parseLegacyDateTime(value)!
		const source = totalsByManilaDay([
			{ amountCentavos: 100, paidAt: at("2025-03-01 23:30") },
			{ amountCentavos: 200, paidAt: at("2025-03-02 08:00") },
		])
		const imported = totalsByManilaDay([{ amountCentavos: 100, paidAt: at("2025-03-01 23:30") }])
		expect(reconcilePaymentTotals(source, imported)).toEqual([
			{
				day: "2025-03-01",
				source: { day: "2025-03-01", count: 1, amountCentavos: 100 },
				imported: { day: "2025-03-01", count: 1, amountCentavos: 100 },
				equal: true,
			},
			{
				day: "2025-03-02",
				source: { day: "2025-03-02", count: 1, amountCentavos: 200 },
				imported: null,
				equal: false,
			},
		])
	})
})
