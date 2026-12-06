import { describe, expect, it } from "vitest"

import { MobileMinVersionSchema } from "./mobile.schema.js"

describe("mobile min-version answer (MOB-6)", () => {
	it("accepts a build number and a store link, or no link", () => {
		const result = MobileMinVersionSchema.safeParse({
			android: {
				minBuild: 5,
				storeUrl: "https://play.google.com/store/apps/details?id=ph.gov.boq.qsps",
			},
			ios: { minBuild: 1, storeUrl: null },
		})
		expect(result.success).toBe(true)
	})

	it("refuses a build number below 1 or one that is not whole", () => {
		const base = { storeUrl: null }
		expect(
			MobileMinVersionSchema.safeParse({
				android: { ...base, minBuild: 0 },
				ios: { ...base, minBuild: 1 },
			}).success
		).toBe(false)
		expect(
			MobileMinVersionSchema.safeParse({
				android: { ...base, minBuild: 1 },
				ios: { ...base, minBuild: 2.5 },
			}).success
		).toBe(false)
	})

	it("needs both platforms", () => {
		expect(
			MobileMinVersionSchema.safeParse({ android: { minBuild: 1, storeUrl: null } }).success
		).toBe(false)
	})
})
