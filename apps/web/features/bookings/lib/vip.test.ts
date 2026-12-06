import { describe, expect, it } from "vitest"

import { vipDayHasRoom, vipServicesAt, vipSlotLabel, vipUsageLabel } from "./vip"

describe("VIP helpers (BKG-7)", () => {
	it("says when a VIP booking goes over capacity", () => {
		expect(vipSlotLabel({ remaining: 3, capacity: 20, assignable: true })).toBe("3 places left")
		expect(vipSlotLabel({ remaining: 1, capacity: 20, assignable: true })).toBe("1 place left")
		expect(vipSlotLabel({ remaining: 0, capacity: 20, assignable: true })).toBe(
			"Full (20): the VIP booking goes over capacity"
		)
		expect(vipSlotLabel({ remaining: 5, capacity: 20, assignable: false })).toBe("Not available")
	})

	it("shows the day's VIP count against the limit", () => {
		expect(vipUsageLabel({ used: 2, dailyLimit: 10 })).toBe("2 of 10 VIP bookings used on this day")
		expect(vipUsageLabel({ used: 10, dailyLimit: 10 })).toBe(
			"The VIP limit for this day is reached (10 of 10)"
		)
		expect(vipUsageLabel({ used: 0, dailyLimit: 0 })).toBe(
			"VIP bookings are turned off (daily limit 0)"
		)
		expect(vipDayHasRoom({ used: 9, dailyLimit: 10 })).toBe(true)
		expect(vipDayHasRoom({ used: 10, dailyLimit: 10 })).toBe(false)
	})

	it("offers only the Services the Scope allows at the Location (RON-302)", () => {
		const services = [
			{ id: 1, serviceCategoryId: 8 },
			{ id: 2, serviceCategoryId: 9 },
		]
		expect(vipServicesAt(services, { serviceCategoryIds: [8] }).map(item => item.id)).toEqual([1])
		expect(vipServicesAt(services, { serviceCategoryIds: null }).map(item => item.id)).toEqual([
			1, 2,
		])
		expect(vipServicesAt(services, null).map(item => item.id)).toEqual([1, 2])
	})
})
