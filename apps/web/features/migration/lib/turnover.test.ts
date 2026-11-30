import { describe, expect, it } from "vitest"

import { formatBytes, isBuilding, totalRows, turnoverStatusVariant } from "./turnover"

describe("turnover helpers (MIG-6)", () => {
	it("sees a queued or running export as building", () => {
		expect(isBuilding([{ status: "ready" }, { status: "running" }])).toBe(true)
		expect(isBuilding([{ status: "queued" }])).toBe(true)
		expect(isBuilding([{ status: "ready" }, { status: "failed" }, { status: "expired" }])).toBe(
			false
		)
	})

	it("formats sizes", () => {
		expect(formatBytes(null)).toBe("-")
		expect(formatBytes(512)).toBe("512 B")
		expect(formatBytes(2048)).toBe("2.0 KB")
		expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB")
	})

	it("adds up the rows of every table", () => {
		expect(
			totalRows({
				tables: [
					{ name: "a", rows: 2 },
					{ name: "b", rows: 5 },
				],
			})
		).toBe(7)
	})

	it("marks failed exports as destructive", () => {
		expect(turnoverStatusVariant("failed")).toBe("destructive")
		expect(turnoverStatusVariant("ready")).toBe("default")
	})
})
