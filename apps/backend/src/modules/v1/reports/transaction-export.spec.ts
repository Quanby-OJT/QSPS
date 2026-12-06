import {
	lastActorWithRole,
	manilaDateAndTime,
	TRANSACTION_EXPORT_COLUMNS,
	transactionExportRow,
	transactionStatusLabel,
} from "./transaction-export"

const BASE = {
	referenceNumber: "QSPS-261203-ABCDEF",
	clientName: "Paula Demo Navarro",
	clientEmail: "client10@example.test",
	status: "paid",
	kind: "regular",
	totalCentavos: 150000,
	createdAt: new Date("2026-12-03T13:40:00.000Z"),
	createdByName: "Paula Demo Navarro",
	lastAction: "Certificate issued",
	lastActor: "Carlo Cashier",
	lastActorRole: "Cashier",
	lastActionAt: new Date("2026-12-04T16:05:00.000Z"),
}

describe("transaction monitor export (RON-294, RON-301)", () => {
	it("has the screen's columns: user, action, date and time of the last action (TOR R033)", () => {
		const headers = TRANSACTION_EXPORT_COLUMNS.map(column => column.header)

		expect(headers).toEqual([
			"Reference Number",
			"Client",
			"Client Email",
			"Status",
			"Booking Kind",
			"Total (centavos)",
			"Created By",
			"Created (Asia/Manila)",
			"Created At (UTC)",
			"Last Action",
			"By",
			"Date (Asia/Manila)",
			"Time (Asia/Manila)",
			"Last Action At (UTC)",
		])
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

	it("fills every column of a row, dating the row by its last action", () => {
		const row = transactionExportRow(BASE)

		for (const column of TRANSACTION_EXPORT_COLUMNS) {
			expect(row[column.key]).not.toBe("")
		}
		expect(row).toMatchObject({
			status: "Paid",
			createdByName: "Paula Demo Navarro",
			created: "2026-12-03 21:40",
			createdAt: "2026-12-03T13:40:00.000Z",
			lastAction: "Certificate issued",
			lastActor: "Carlo Cashier (Cashier)",
			date: "2026-12-05",
			time: "00:05",
			lastActionAt: "2026-12-04T16:05:00.000Z",
		})
	})

	it("writes System for an action without a user, never a blank", () => {
		const row = transactionExportRow({
			...BASE,
			createdByName: null,
			lastAction: "Payment expired",
			lastActor: "System",
			lastActorRole: null,
		})

		expect(row.lastActor).toBe("System")
		expect(row.createdByName).toBe("System")
		for (const column of TRANSACTION_EXPORT_COLUMNS) {
			expect(row[column.key]).not.toBe("")
		}
	})

	it("adds the role to the By cell only when there is one", () => {
		expect(lastActorWithRole({ lastActor: "Ana", lastActorRole: "Cashier" })).toBe("Ana (Cashier)")
		expect(lastActorWithRole({ lastActor: "System", lastActorRole: null })).toBe("System")
	})

	it("labels every booking status", () => {
		expect(transactionStatusLabel("pending_payment")).toBe("Booked, awaiting payment")
		expect(transactionStatusLabel("refunded")).toBe("Refunded")
		expect(transactionStatusLabel("something_new")).toBe("something_new")
	})
})
