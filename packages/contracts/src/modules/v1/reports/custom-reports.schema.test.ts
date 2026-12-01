import { describe, expect, it } from "vitest"

import {
	CUSTOM_REPORT_STARTER,
	CustomReportDefinitionSchema,
	CustomReportPreviewSchema,
} from "./custom-reports.schema.js"

describe("custom report definitions", () => {
	it("accepts the starter definition", () => {
		expect(CustomReportDefinitionSchema.parse(CUSTOM_REPORT_STARTER)).toEqual(CUSTOM_REPORT_STARTER)
	})

	it.each([
		{ columns: ["reference", "reference"] },
		{ columns: ["bad.field"] },
		{ groupBy: ["location"], measures: [{ operation: "count" }] },
		{ columns: ["location"], groupBy: ["location"] },
		{ measures: [{ operation: "count" }, { operation: "count" }] },
	])("rejects invalid fields, groups or duplicate measures: %o", change => {
		expect(
			CustomReportDefinitionSchema.safeParse({
				columns: ["reference"],
				filters: [],
				groupBy: [],
				measures: [],
				...change,
			}).success
		).toBe(false)
	})

	it("rejects reversed dates and invalid calendar dates", () => {
		const input = { categoryId: 1, definition: CUSTOM_REPORT_STARTER }
		expect(
			CustomReportPreviewSchema.safeParse({
				...input,
				dateFrom: "2026-11-30",
				dateTo: "2026-11-01",
			}).success
		).toBe(false)
		expect(
			CustomReportPreviewSchema.safeParse({
				...input,
				dateFrom: "2026-11-01",
				dateTo: "2026-11-31",
			}).success
		).toBe(false)
	})
})
