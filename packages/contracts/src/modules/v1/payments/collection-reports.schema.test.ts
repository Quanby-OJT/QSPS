import { describe, expect, it } from "vitest"

import {
	CloseCollectionDaySchema,
	CollectionDateSchema,
	CollectionReportExportSchema,
	RecordDepositSchema,
} from "./collection-reports.schema"

const SLIP_KEY = "deposit-slips/user_1/0b5c3e1a-9d2f-4c8e-a1b2-3c4d5e6f7a8b.jpg"

describe("collection report schemas (PAY-10)", () => {
	it("accepts only real calendar dates", () => {
		expect(CollectionDateSchema.safeParse("2026-12-01").success).toBe(true)
		expect(CollectionDateSchema.safeParse("2026-02-30").success).toBe(false)
		expect(CollectionDateSchema.safeParse("12/01/2026").success).toBe(false)
	})

	it("closes a day by date and Location", () => {
		expect(
			CloseCollectionDaySchema.safeParse({ businessDate: "2026-12-01", locationId: 2 }).success
		).toBe(true)
		expect(CloseCollectionDaySchema.safeParse({ businessDate: "2026-12-01" }).success).toBe(false)
	})

	it("records a deposit with bank, reference, a positive amount and an uploaded slip", () => {
		const deposit = {
			id: "3",
			bank: " Landbank ",
			depositedOn: "2026-12-02",
			reference: "DS-00123",
			amountCentavos: 150_000,
			slipKey: SLIP_KEY,
		}
		const parsed = RecordDepositSchema.safeParse(deposit)
		expect(parsed.success).toBe(true)
		expect(parsed.data).toMatchObject({ id: 3, bank: "Landbank" })
		expect(RecordDepositSchema.safeParse({ ...deposit, amountCentavos: 0 }).success).toBe(false)
		expect(RecordDepositSchema.safeParse({ ...deposit, reference: " " }).success).toBe(false)
	})

	it("refuses a slip key that is not a deposit slip upload", () => {
		const base = {
			id: 3,
			bank: "Landbank",
			depositedOn: "2026-12-02",
			reference: "DS-00123",
			amountCentavos: 100,
		}
		for (const slipKey of [
			"receipts/user_1/0b5c3e1a-9d2f-4c8e-a1b2-3c4d5e6f7a8b.jpg",
			"deposit-slips/../0b5c3e1a-9d2f-4c8e-a1b2-3c4d5e6f7a8b.jpg",
			"deposit-slips/user_1/0b5c3e1a-9d2f-4c8e-a1b2-3c4d5e6f7a8b.exe",
		]) {
			expect(RecordDepositSchema.safeParse({ ...base, slipKey }).success).toBe(false)
		}
	})

	it("exports as PDF unless Excel is asked for", () => {
		expect(CollectionReportExportSchema.parse({}).format).toBe("pdf")
		expect(CollectionReportExportSchema.parse({ format: "xlsx" }).format).toBe("xlsx")
		expect(CollectionReportExportSchema.safeParse({ format: "csv" }).success).toBe(false)
	})
})
