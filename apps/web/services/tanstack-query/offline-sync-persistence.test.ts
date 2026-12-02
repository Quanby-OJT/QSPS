import { describe, expect, it } from "vitest"

import { ApiError } from "@/core/lib/api-error"
import { shouldDehydrateMutation } from "@/services/tanstack-query/query-client"
import { isFinalServerAnswer } from "@/services/tanstack-query/server-answer"

function offline(state: { isPaused?: boolean; status: string; error?: unknown }) {
	return {
		options: { mutationKey: ["offline", "processing", "assess"] as readonly unknown[] },
		state: { isPaused: false, ...state },
	}
}

describe("isFinalServerAnswer", () => {
	it("treats 4xx answers as final", () => {
		expect(isFinalServerAnswer(new ApiError(409, "held"))).toBe(true)
		expect(isFinalServerAnswer(new ApiError(403, "other user"))).toBe(true)
	})

	it("treats no answer, 5xx, 408 and 429 as worth sending again", () => {
		expect(isFinalServerAnswer(new TypeError("Failed to fetch"))).toBe(false)
		expect(isFinalServerAnswer(new ApiError(502, "bad gateway"))).toBe(false)
		expect(isFinalServerAnswer(new ApiError(408, "timeout"))).toBe(false)
		expect(isFinalServerAnswer(new ApiError(429, "slow down"))).toBe(false)
	})
})

describe("shouldDehydrateMutation", () => {
	it("keeps paused mutations", () => {
		expect(shouldDehydrateMutation({ state: { isPaused: true } })).toBe(true)
	})

	it("keeps offline mutations that are still in flight", () => {
		expect(shouldDehydrateMutation(offline({ status: "pending" }))).toBe(true)
	})

	it("keeps offline mutations that failed because the server went away", () => {
		expect(
			shouldDehydrateMutation(offline({ status: "error", error: new TypeError("Failed to fetch") }))
		).toBe(true)
		expect(
			shouldDehydrateMutation(offline({ status: "error", error: new ApiError(503, "down") }))
		).toBe(true)
	})

	it("drops offline mutations the server answered with a conflict", () => {
		expect(
			shouldDehydrateMutation(offline({ status: "error", error: new ApiError(409, "held") }))
		).toBe(false)
	})

	it("drops ordinary online mutations", () => {
		expect(
			shouldDehydrateMutation({
				options: { mutationKey: ["bookings", "create"] },
				state: { isPaused: false, status: "error", error: new TypeError("Failed to fetch") },
			})
		).toBe(false)
	})
})
