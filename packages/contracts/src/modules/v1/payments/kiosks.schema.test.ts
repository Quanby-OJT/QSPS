import { describe, expect, it } from "vitest"

import { KioskBookingProofSchema, KioskPayInputSchema, RegisterKioskSchema } from "./kiosks.schema"

const token = "A".repeat(43)

describe("kiosk schemas (PAY-9)", () => {
	it("accepts a Reference Number typed in lowercase with spaces, plus a birth date", () => {
		const parsed = KioskBookingProofSchema.safeParse({
			deviceToken: token,
			referenceNumber: " qsps-261201-ab12cd ",
			birthDate: "1990-05-17",
		})
		expect(parsed.success).toBe(true)
		expect(parsed.data?.referenceNumber).toBe("QSPS-261201-AB12CD")
	})

	it("refuses a missing or impossible birth date", () => {
		for (const birthDate of ["", "17/05/1990", "1990-02-30"]) {
			expect(
				KioskBookingProofSchema.safeParse({
					deviceToken: token,
					referenceNumber: "QSPS-261201-AB12CD",
					birthDate,
				}).success
			).toBe(false)
		}
	})

	it("refuses anything that is not a device token", () => {
		expect(
			KioskBookingProofSchema.safeParse({
				deviceToken: "not-a-token",
				referenceNumber: "QSPS-261201-AB12CD",
				birthDate: "1990-05-17",
			}).success
		).toBe(false)
	})

	it("needs a channel to pay and a name and Location to register", () => {
		expect(
			KioskPayInputSchema.safeParse({
				deviceToken: token,
				referenceNumber: "QSPS-261201-AB12CD",
				birthDate: "1990-05-17",
			}).success
		).toBe(false)
		expect(RegisterKioskSchema.safeParse({ name: "  ", locationId: 1 }).success).toBe(false)
		expect(RegisterKioskSchema.safeParse({ name: "Lobby kiosk 1", locationId: 1 }).success).toBe(
			true
		)
	})
})
