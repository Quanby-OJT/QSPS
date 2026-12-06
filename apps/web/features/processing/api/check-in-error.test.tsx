import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/core/lib/api-error"

import { CheckInPaymentRequiredError, useCheckInMutation } from "./processing.hooks"

/** The check-in refusal of an unpaid Booking keeps its data for the screen. */
function wrapper({ children }: { children: ReactNode }) {
	const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function respond(status: number, body: unknown) {
	vi.spyOn(globalThis, "fetch").mockResolvedValue(
		new Response(JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		})
	)
}

const MESSAGE =
	"Payment required: booking QSPS-261202-AB12CD is not paid yet, so the client cannot be checked in."

describe("useCheckInMutation errors", () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it("turns the payment-required refusal into a CheckInPaymentRequiredError", async () => {
		const data = {
			reason: "payment_required",
			bookingId: 31,
			referenceNumber: "QSPS-261202-AB12CD",
			items: [
				{
					bookingItemId: 41,
					serviceName: "Physical Examination",
					locationName: "BOQ Manila",
					status: "booked",
				},
			],
		}
		respond(409, { defined: false, code: "CONFLICT", status: 409, message: MESSAGE, data })
		const { result } = renderHook(() => useCheckInMutation(), { wrapper })

		const error = await result.current
			.mutateAsync({ referenceNumber: "QSPS-261202-AB12CD" })
			.catch((reason: unknown) => reason)

		expect(error).toBeInstanceOf(CheckInPaymentRequiredError)
		expect((error as CheckInPaymentRequiredError).message).toBe(MESSAGE)
		expect((error as CheckInPaymentRequiredError).status).toBe(409)
		expect((error as CheckInPaymentRequiredError).details).toEqual(data)
	})

	it("keeps any other refusal a plain ApiError", async () => {
		respond(404, { code: "NOT_FOUND", status: 404, message: "No booking X at your location" })
		const { result } = renderHook(() => useCheckInMutation(), { wrapper })

		const error = await result.current
			.mutateAsync({ referenceNumber: "QSPS-261202-AB12CD" })
			.catch((reason: unknown) => reason)

		expect(error).toBeInstanceOf(ApiError)
		expect(error).not.toBeInstanceOf(CheckInPaymentRequiredError)
		expect((error as ApiError).message).toBe("No booking X at your location")
	})
})
