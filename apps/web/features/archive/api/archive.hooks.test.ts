import { describe, expect, it } from "vitest"

import { archiveQueryString } from "./archive.hooks"

// RON-244: the viewer sends only the filters that were filled in.
describe("archiveQueryString", () => {
	it("leaves out empty filters", () => {
		expect(archiveQueryString({ from: "", to: undefined, reference: "" })).toBe("")
	})

	it("keeps filled filters", () => {
		expect(
			archiveQueryString({ dataClass: "payment_events", from: "2026-01-01", reference: "evt 1" })
		).toBe("?dataClass=payment_events&from=2026-01-01&reference=evt+1")
	})
})
