import { describe, expect, it } from "vitest"

import {
	changedFields,
	changeValueLines,
	formatChangeField,
	pendingApprovalMessage,
} from "./change-values"

describe("formatChangeField", () => {
	it("shows centavos as pesos and basis points as a percentage", () => {
		expect(formatChangeField("feeCentavos", 15000)).toBe("₱150.00")
		expect(formatChangeField("convenienceFeeBps", 150)).toBe("1.50%")
	})

	it("shows booleans, lists and empty values in words", () => {
		expect(formatChangeField("isEnabled", true)).toBe("Yes")
		expect(formatChangeField("permissions", ["a:read", "b:manage"])).toBe("a:read, b:manage")
		expect(formatChangeField("revoked", [])).toBe("None")
		expect(formatChangeField("providerCode", null)).toBe("None")
	})
})

describe("changeValueLines", () => {
	it("labels each field and leaves out the default marker", () => {
		expect(changeValueLines({ value: 90, isDefault: true })).toEqual([
			{ field: "value", label: "Value", text: "90" },
		])
	})
})

describe("changedFields", () => {
	it("finds the fields whose value changed", () => {
		expect(
			changedFields(
				{ providerCode: "fake", convenienceFeeCentavos: 1500, isEnabled: true },
				{ providerCode: "linkbiz", convenienceFeeCentavos: 1500, isEnabled: true }
			)
		).toEqual(new Set(["providerCode"]))
	})
})

describe("pendingApprovalMessage", () => {
	it("names the request and says the live value is unchanged", () => {
		expect(pendingApprovalMessage("Unpaid booking hold", 4)).toBe(
			"Unpaid booking hold: sent for approval (request #4). The current value stays until an approver approves it."
		)
	})
})
