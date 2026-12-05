import { describe, expect, it } from "vitest"

import type { TurnoverComponent } from "@repo/contracts"

import {
	componentStatusVariant,
	formatBytes,
	incompleteComponents,
	isBuilding,
	totalFiles,
	totalRows,
	turnoverStatusVariant,
} from "./turnover"

const part = (
	name: TurnoverComponent["name"],
	status: TurnoverComponent["status"],
	fileCount = 1
): TurnoverComponent => ({ name, status, fileCount, sizeBytes: 10, note: null })

describe("turnover parts (RON-245)", () => {
	it("counts stored files, which the API only counts, in the file total", () => {
		const files = [{ path: "a", sizeBytes: 1, sha256: "x" }]
		expect(totalFiles({ files, components: [part("storedFiles", "included", 40)] })).toBe(41)
		expect(totalFiles({ files })).toBe(1)
	})

	it("lists the parts that are partial or missing", () => {
		const components = [
			part("database", "included"),
			part("storedFiles", "partial"),
			part("source", "missing"),
		]
		expect(incompleteComponents({ components }).map(item => item.name)).toEqual([
			"storedFiles",
			"source",
		])
		expect(incompleteComponents({})).toEqual([])
	})

	it("marks a missing part as destructive", () => {
		expect(componentStatusVariant("missing")).toBe("destructive")
		expect(componentStatusVariant("partial")).toBe("secondary")
		expect(componentStatusVariant("included")).toBe("default")
	})

	it("formats gigabytes", () => {
		expect(formatBytes(3 * 1024 * 1024 * 1024)).toBe("3.00 GB")
	})
})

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
