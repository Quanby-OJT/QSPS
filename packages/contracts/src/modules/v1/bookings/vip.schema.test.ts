import { describe, expect, it } from "vitest"

import {
	CreateVipBookingSchema,
	VipOptionsSchema,
	VipSlotsRequestSchema,
	VipSlotsSchema,
} from "./vip.schema.js"

const booking = {
	clientId: "client-1",
	scheduleSlotId: 7,
	justification: "  Department of Health Secretary, per the Director's memo  ",
}

describe("VIP schemas (BKG-7)", () => {
	it("needs a justification of at least ten characters, trimmed", () => {
		expect(CreateVipBookingSchema.parse(booking)).toMatchObject({
			justification: "Department of Health Secretary, per the Director's memo",
			acceptedPolicyDocumentIds: [],
		})
		expect(CreateVipBookingSchema.safeParse({ ...booking, justification: "  VIP  " }).success).toBe(
			false
		)
		expect(CreateVipBookingSchema.safeParse({ clientId: "c", scheduleSlotId: 7 }).success).toBe(
			false
		)
	})

	it("needs a client and a slot", () => {
		expect(CreateVipBookingSchema.safeParse({ ...booking, clientId: "" }).success).toBe(false)
		expect(CreateVipBookingSchema.safeParse({ ...booking, scheduleSlotId: 0 }).success).toBe(false)
	})

	it("reads the slot query from the URL", () => {
		expect(
			VipSlotsRequestSchema.parse({ serviceId: "1", locationId: "2", date: "2026-12-04" })
		).toEqual({ serviceId: 1, locationId: 2, date: "2026-12-04" })
		expect(
			VipSlotsRequestSchema.safeParse({ serviceId: "1", locationId: "2", date: "2026-02-30" })
				.success
		).toBe(false)
	})

	it("reads slot times from JSON strings and allows a full slot", () => {
		const parsed = VipSlotsSchema.parse({
			date: "2026-12-04",
			dailyLimit: 10,
			used: 1,
			outsideScope: false,
			slots: [
				{
					id: 7,
					startsAt: "2026-12-04T00:00:00.000Z",
					endsAt: "2026-12-04T04:00:00.000Z",
					capacity: 20,
					bookedCount: 21,
					remaining: -1,
					assignable: true,
				},
			],
		})
		expect(parsed.slots[0]?.startsAt).toBeInstanceOf(Date)
	})

	it("says whether the choice is outside the caller's Scope", () => {
		const base = { date: "2026-12-04", dailyLimit: 10, used: 0, slots: [] }
		expect(VipSlotsSchema.parse({ ...base, outsideScope: true }).outsideScope).toBe(true)
		expect(VipSlotsSchema.safeParse(base).success).toBe(false)
	})

	it("lists Locations with the Service Categories allowed there, null for all", () => {
		const location = {
			id: 10,
			code: "MNL",
			name: "Manila",
			address: "Port Area",
			region: "NCR",
			isActive: true,
			cardOffsetXMm: 0,
			cardOffsetYMm: 0,
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
		}
		const parsed = VipOptionsSchema.parse({
			locations: [
				{ ...location, serviceCategoryIds: [8] },
				{ ...location, id: 11, serviceCategoryIds: null },
			],
			services: [],
		})
		expect(parsed.locations.map(item => item.serviceCategoryIds)).toEqual([[8], null])
	})
})
