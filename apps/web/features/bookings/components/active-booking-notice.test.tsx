import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { ActiveBookingError, readError } from "@/features/bookings/api/bookings.hooks"

import { ActiveBookingNotice } from "./active-booking-notice"

/** The 409 body oRPC sends for the contract's typed ACTIVE_BOOKING_EXISTS error. */
function activeBookingResponse(reason: "unpaid" | "upcoming", message: string) {
	return new Response(
		JSON.stringify({
			defined: true,
			code: "ACTIVE_BOOKING_EXISTS",
			status: 409,
			message,
			data: { bookingId: 12, referenceNumber: "QSPS-261116-ZZ99ZZ", reason },
		}),
		{ status: 409, headers: { "Content-Type": "application/json" } }
	)
}

describe("one active booking per client (RON-250)", () => {
	it("reads the typed refusal as an ActiveBookingError naming the booking", async () => {
		const error = await readError(
			activeBookingResponse(
				"upcoming",
				"You already have an upcoming appointment (QSPS-261116-ZZ99ZZ)."
			)
		)

		expect(error).toBeInstanceOf(ActiveBookingError)
		expect(error).toMatchObject({
			status: 409,
			bookingId: 12,
			referenceNumber: "QSPS-261116-ZZ99ZZ",
			reason: "upcoming",
			message: "You already have an upcoming appointment (QSPS-261116-ZZ99ZZ).",
		})
	})

	it("keeps an ordinary 409 without the code as a plain API error", async () => {
		const error = await readError(
			new Response(JSON.stringify({ code: "CONFLICT", message: "Slot full" }), { status: 409 })
		)

		expect(error).not.toBeInstanceOf(ActiveBookingError)
		expect(error.message).toBe("Slot full")
	})

	it("shows the message for an unpaid booking with a link to it", () => {
		render(
			<ActiveBookingNotice
				error={{
					message:
						"You already have a booking awaiting payment (QSPS-261116-ZZ99ZZ). Pay or cancel it before booking again.",
					bookingId: 12,
					referenceNumber: "QSPS-261116-ZZ99ZZ",
					reason: "unpaid",
				}}
			/>
		)

		const alert = screen.getByRole("alert")
		expect(alert).toHaveTextContent("You have a booking awaiting payment")
		expect(alert).toHaveTextContent("Pay or cancel it before booking again.")
		expect(screen.getByRole("link", { name: "View booking QSPS-261116-ZZ99ZZ" })).toHaveAttribute(
			"href",
			"/transactions/12"
		)
	})

	it("says the appointment is upcoming for a paid booking", () => {
		render(
			<ActiveBookingNotice
				error={{
					message: "You already have an upcoming appointment (QSPS-261116-ZZ99ZZ).",
					bookingId: 12,
					referenceNumber: "QSPS-261116-ZZ99ZZ",
					reason: "upcoming",
				}}
			/>
		)

		expect(screen.getByRole("alert")).toHaveTextContent("You have an upcoming appointment")
	})
})
