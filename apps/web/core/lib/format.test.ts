import { describe, expect, it } from "vitest"

import { formatDateOnly, formatDateTime, formatNumber, manilaDateKey } from "./format"

describe("format helpers", () => {
	it("groups numbers the en-PH way", () => {
		expect(formatNumber(1234567.5)).toBe("1,234,567.5")
	})

	it("shows instants in Manila time", () => {
		// 16:30 UTC is 00:30 the next day in Manila.
		expect(formatDateTime("2026-11-22T16:30:00.000Z")).toMatch(/^Nov 23, 2026, 12:30\s?am$/i)
	})

	it("does not shift date-only values", () => {
		expect(formatDateOnly("2026-12-01")).toBe("Dec 1, 2026")
		expect(formatDateOnly(new Date("2026-12-01T00:00:00Z"))).toBe("Dec 1, 2026")
	})

	it("gives the Manila calendar day as YYYY-MM-DD", () => {
		expect(manilaDateKey(new Date("2026-11-22T15:59:00.000Z"))).toBe("2026-11-22")
		expect(manilaDateKey(new Date("2026-11-22T16:00:00.000Z"))).toBe("2026-11-23")
	})
})
