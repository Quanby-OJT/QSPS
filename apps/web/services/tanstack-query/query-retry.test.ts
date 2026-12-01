import { describe, expect, it } from "vitest"

import { shouldRetryQuery } from "./query-client"

describe("shouldRetryQuery", () => {
	it("never retries a forbidden, unauthorised or missing answer", () => {
		for (const status of [400, 401, 403, 404, 409]) {
			expect(shouldRetryQuery(0, { status })).toBe(false)
		}
	})

	it("retries server errors, timeouts and rate limits up to three times", () => {
		for (const status of [500, 503, 408, 429]) {
			expect(shouldRetryQuery(0, { status })).toBe(true)
			expect(shouldRetryQuery(3, { status })).toBe(false)
		}
	})

	it("retries a network failure that has no status", () => {
		expect(shouldRetryQuery(1, new TypeError("Failed to fetch"))).toBe(true)
	})
})
