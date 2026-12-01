import { describe, expect, it } from "vitest"

import { formatReferenceInput } from "./reference-number"

describe("formatReferenceInput", () => {
	it("adds the dashes and uppercases as you type", () => {
		expect(formatReferenceInput("q")).toBe("Q")
		expect(formatReferenceInput("qsps")).toBe("QSPS")
		expect(formatReferenceInput("qsps2")).toBe("QSPS-2")
		expect(formatReferenceInput("qsps261201")).toBe("QSPS-261201")
		expect(formatReferenceInput("qsps261201mb87se")).toBe("QSPS-261201-MB87SE")
	})

	it("keeps a pasted or scanned reference and stops at 18 characters", () => {
		expect(formatReferenceInput(" QSPS-261201-MB87SE ")).toBe("QSPS-261201-MB87SE")
		expect(formatReferenceInput("QSPS-1231323123123123123123")).toBe("QSPS-123132-312312")
	})

	it("leaves old-system references in their own shape", () => {
		expect(formatReferenceInput("boq-2026-0100")).toBe("BOQ-2026-0100")
	})
})
