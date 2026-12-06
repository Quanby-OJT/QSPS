import {
	manilaDateAndTime,
	TRANSACTION_EXPORT_COLUMNS,
	transactionActionLabel,
	transactionExportRow,
} from "./transaction-export"

describe("transaction monitor export (RON-294)", () => {
	it("has user, action, date and time columns", () => {
		const headers = TRANSACTION_EXPORT_COLUMNS.map(column => column.header)

		expect(headers).toEqual(
			expect.arrayContaining([
				"Client",
				"Created By",
				"Action",
				"Date (Asia/Manila)",
				"Time (Asia/Manila)",
			])
		)
	})

	it("splits a UTC instant into the Manila date and time", () => {
		expect(manilaDateAndTime(new Date("2026-12-03T13:40:00.000Z"))).toEqual({
			date: "2026-12-03",
			time: "21:40",
		})
		// After 16:00 UTC it is already the next day in Manila.
		expect(manilaDateAndTime(new Date("2026-12-03T16:05:00.000Z"))).toEqual({
			date: "2026-12-04",
			time: "00:05",
		})
	})

	it("fills every column of a row", () => {
		const row = transactionExportRow({
			referenceNumber: "QSPS-261203-ABCDEF",
			clientName: "Paula Demo Navarro",
			clientEmail: "client10@example.test",
			status: "cancelled",
			kind: "regular",
			totalCentavos: 150000,
			createdAt: new Date("2026-12-03T13:40:00.000Z"),
			createdByName: "Paula Demo Navarro",
		})

		for (const column of TRANSACTION_EXPORT_COLUMNS) {
			expect(row[column.key]).not.toBe("")
		}
		expect(row).toMatchObject({
			action: "Cancelled",
			date: "2026-12-03",
			time: "21:40",
			createdAt: "2026-12-03T13:40:00.000Z",
		})
	})

	it("labels every booking status as an action", () => {
		expect(transactionActionLabel("pending_payment")).toBe("Booked, awaiting payment")
		expect(transactionActionLabel("refunded")).toBe("Refunded")
		expect(transactionActionLabel("something_new")).toBe("something_new")
	})
})
