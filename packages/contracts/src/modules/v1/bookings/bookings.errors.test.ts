import { describe, expect, it } from "vitest"

import { bookingsContract, createBookingErrors } from "./bookings.contract.js"
import { ACTIVE_BOOKING_EXISTS, ActiveBookingErrorDataSchema } from "./bookings.schema.js"

describe("bookings.create error map (RON-250)", () => {
	it("declares ACTIVE_BOOKING_EXISTS as a 409 with the booking in the way", () => {
		expect(ACTIVE_BOOKING_EXISTS).toBe("ACTIVE_BOOKING_EXISTS")
		expect(createBookingErrors[ACTIVE_BOOKING_EXISTS].status).toBe(409)
		expect(bookingsContract.create["~orpc"].errorMap).toHaveProperty(ACTIVE_BOOKING_EXISTS)
	})

	it("accepts the data the service sends, and only the two reasons", () => {
		expect(
			ActiveBookingErrorDataSchema.parse({
				bookingId: 12,
				referenceNumber: "QSPS-261116-ZZ99ZZ",
				reason: "upcoming",
			})
		).toEqual({ bookingId: 12, referenceNumber: "QSPS-261116-ZZ99ZZ", reason: "upcoming" })
		expect(
			ActiveBookingErrorDataSchema.safeParse({
				bookingId: 12,
				referenceNumber: "QSPS-261116-ZZ99ZZ",
				reason: "completed",
			}).success
		).toBe(false)
	})
})
