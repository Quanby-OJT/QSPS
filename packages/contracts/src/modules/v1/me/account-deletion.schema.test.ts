import { describe, expect, it } from "vitest"

import { DeleteAccountSchema } from "./me.schema.js"

describe("DeleteAccountSchema (AUTH-5)", () => {
	it("needs DELETE typed exactly", () => {
		expect(DeleteAccountSchema.safeParse({ confirm: "DELETE" }).success).toBe(true)
		expect(DeleteAccountSchema.safeParse({ confirm: "delete" }).success).toBe(false)
		expect(DeleteAccountSchema.safeParse({}).success).toBe(false)
	})

	it("takes an optional, non-empty password", () => {
		expect(DeleteAccountSchema.safeParse({ confirm: "DELETE", password: "secret" }).success).toBe(
			true
		)
		expect(DeleteAccountSchema.safeParse({ confirm: "DELETE", password: "" }).success).toBe(false)
	})
})
