import { isOverdue, nextWorkingDay, totalsOf } from "./collection-days"

describe("collection days (PAY-10)", () => {
	it("totals each tender and the day", () => {
		expect(
			totalsOf([
				{ tenderType: "cash", amountCentavos: 150000 },
				{ tenderType: "card", amountCentavos: 50000 },
				{ tenderType: "check", amountCentavos: 20000 },
				{ tenderType: "cash", amountCentavos: 10000 },
			])
		).toEqual({
			receiptCount: 4,
			cashCentavos: 160000,
			cardCentavos: 50000,
			checkCentavos: 20000,
			totalCentavos: 230000,
		})
	})

	it("skips the weekend for the next working day", () => {
		expect(nextWorkingDay("2026-12-01")).toBe("2026-12-02") // Tuesday → Wednesday
		expect(nextWorkingDay("2026-12-04")).toBe("2026-12-07") // Friday → Monday
		expect(nextWorkingDay("2026-12-05")).toBe("2026-12-07") // Saturday → Monday
		expect(nextWorkingDay("2026-12-31")).toBe("2027-01-01")
	})

	it("flags a day still open after the next working day", () => {
		expect(isOverdue("2026-12-01", "2026-12-02")).toBe(false)
		expect(isOverdue("2026-12-01", "2026-12-03")).toBe(true)
		expect(isOverdue("2026-12-04", "2026-12-07")).toBe(false) // Friday, closed Monday
		expect(isOverdue("2026-12-04", "2026-12-08")).toBe(true)
	})
})
