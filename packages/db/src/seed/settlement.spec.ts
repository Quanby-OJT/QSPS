import { describe, expect, it } from "vitest"

import { describeSettlementDay, latestSettlementDay } from "./settlement.js"

describe("latestSettlementDay", () => {
	it("picks the most recent day and lists its providers in order", () => {
		const found = latestSettlementDay([
			{ day: "2026-12-04", providerCode: "demo-gcash", payments: 2 },
			{ day: "2026-12-05", providerCode: "demo-maya", payments: 1 },
			{ day: "2026-12-05", providerCode: "demo-gcash", payments: 3 },
		])
		expect(found?.day).toBe("2026-12-05")
		expect(found?.providers.map(row => row.providerCode)).toEqual(["demo-gcash", "demo-maya"])
		expect(describeSettlementDay(found)).toBe("2026-12-05: demo-gcash 3, demo-maya 1")
	})

	it("says so when there is no demo payment to settle", () => {
		const found = latestSettlementDay([])
		expect(found).toBeNull()
		expect(describeSettlementDay(found)).toBe("none in the last 7 days")
	})
})
