import { describe, expect, it } from "vitest"

import { buildSeedPayment, DEMO_CHANNEL_PROVIDERS, seedTransactionNumber } from "./payments.js"

const createdAt = new Date("2026-10-01T02:00:00Z")

describe("buildSeedPayment", () => {
	it("builds an onsite cashier payment the way PaymentService.collectOnsite stores it", () => {
		expect(
			buildSeedPayment({
				kind: "onsite",
				bookingId: 7,
				amountCentavos: 150000,
				status: "succeeded",
				createdAt,
				collectedBy: "demo-staff-cashier-mnl",
				tenderType: "cash",
				referenceKey: "QSPS-261001-ABCDEF",
			})
		).toMatchObject({
			bookingId: 7,
			channelCode: "onsite",
			providerCode: "onsite",
			providerReference: "onsite_QSPS-261001-ABCDEF",
			convenienceFeeCentavos: 0,
			collectedBy: "demo-staff-cashier-mnl",
			tenderType: "cash",
			needsReview: false,
			isSimulated: false,
			updatedAt: createdAt,
		})
	})

	it("builds a gateway payment with its channel, provider and fee, and no cashier", () => {
		const row = buildSeedPayment({
			kind: "gateway",
			bookingId: 8,
			amountCentavos: 152500,
			convenienceFeeCentavos: 2500,
			channelCode: "gcash",
			providerCode: "fake",
			referenceKey: "seed-QSPS-261001-ABCDEF-1",
			status: "failed",
			createdAt,
		})
		expect(row).toMatchObject({
			channelCode: "gcash",
			providerCode: "fake",
			providerReference: "seed-QSPS-261001-ABCDEF-1",
			convenienceFeeCentavos: 2500,
			collectedBy: null,
			tenderType: null,
			status: "failed",
			// Integration item 2: the fake gateway is a simulator.
			isSimulated: true,
		})
	})

	it.each(Object.entries(DEMO_CHANNEL_PROVIDERS))(
		"flags a %s payment through %s as simulated",
		(channelCode, providerCode) => {
			const row = buildSeedPayment({
				kind: "gateway",
				bookingId: 9,
				amountCentavos: 151500,
				convenienceFeeCentavos: 1500,
				channelCode,
				providerCode,
				referenceKey: "GC-261001-ABCDEFGH",
				status: "succeeded",
				createdAt,
			})
			expect(row.isSimulated).toBe(true)
			expect(row.providerCode).toBe(providerCode)
		}
	)

	it("does not flag a gateway payment through a real provider", () => {
		const row = buildSeedPayment({
			kind: "gateway",
			bookingId: 9,
			amountCentavos: 151500,
			convenienceFeeCentavos: 1500,
			channelCode: "linkbiz",
			providerCode: "linkbiz",
			referenceKey: "LB-1",
			status: "succeeded",
			createdAt,
		})
		expect(row.isSimulated).toBe(false)
	})
})

describe("seedTransactionNumber", () => {
	it("uses WT-A's demo transaction-number format with the brand prefix", () => {
		const pattern = /^(GC|MY|CD|LB)-\d{6}-[0-9A-Z]{8}$/
		expect(seedTransactionNumber("gcash", "261001", "k")).toMatch(/^GC-261001-/)
		expect(seedTransactionNumber("maya", "261001", "k")).toMatch(/^MY-261001-/)
		expect(seedTransactionNumber("card", "261001", "k")).toMatch(/^CD-261001-/)
		expect(seedTransactionNumber("linkbiz", "261001", "k")).toMatch(/^LB-261001-/)
		expect(seedTransactionNumber("gcash", "261001", "k")).toMatch(pattern)
	})

	it("is stable for a key and differs between keys", () => {
		expect(seedTransactionNumber("gcash", "261001", "a")).toBe(
			seedTransactionNumber("gcash", "261001", "a")
		)
		expect(seedTransactionNumber("gcash", "261001", "a")).not.toBe(
			seedTransactionNumber("gcash", "261001", "b")
		)
	})
})
