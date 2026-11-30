import { describe, expect, it } from "vitest"

import { canCommit, commitLabel, pageCount, rawPreview } from "./imports"

describe("data import helpers (MIG-1)", () => {
	it("allows commit only for a checked or stopped batch with valid records left", () => {
		expect(canCommit({ status: "validated", validCount: 3 })).toBe(true)
		expect(canCommit({ status: "failed", validCount: 1 })).toBe(true)
		expect(canCommit({ status: "failed", validCount: 0 })).toBe(true)
		expect(canCommit({ status: "validated", validCount: 0 })).toBe(false)
		expect(canCommit({ status: "committing", validCount: 3 })).toBe(false)
		expect(canCommit({ status: "committed", validCount: 0 })).toBe(false)
	})

	it("labels commit and resume", () => {
		expect(commitLabel({ status: "validated", validCount: 1 })).toBe("Commit 1 valid record")
		expect(commitLabel({ status: "validated", validCount: 4 })).toBe("Commit 4 valid records")
		expect(commitLabel({ status: "failed", validCount: 2 })).toBe("Resume import (2 left)")
		expect(commitLabel({ status: "failed", validCount: 0 })).toBe("Finish import")
	})

	it("previews a record and cuts long ones", () => {
		expect(rawPreview({ code: "MNL", active: true })).toBe("code=MNL, active=true")
		expect(rawPreview({ name: "x".repeat(200) }, 20)).toHaveLength(20)
	})

	it("counts pages, at least one", () => {
		expect(pageCount(0, 50)).toBe(1)
		expect(pageCount(51, 50)).toBe(2)
	})
})
