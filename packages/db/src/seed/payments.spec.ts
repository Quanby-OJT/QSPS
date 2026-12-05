import { describe, expect, it } from "vitest"

import { buildSeedPayment } from "./payments.js"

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
		})
	})
})
