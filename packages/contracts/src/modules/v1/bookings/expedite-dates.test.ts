import { describe, expect, it } from "vitest"

import {
	classifyExpediteDate,
	daysBetweenDates,
	type ExpediteDateRules,
	type ExpediteDateSlot,
} from "./expedite-dates.js"

/** Monday 7 December 2026, 10:00 in Manila. */
const NOW = new Date("2026-12-07T02:00:00.000Z")
const TODAY = "2026-12-07"
const RULES: ExpediteDateRules = { enabled: true, shortNoticeHours: 0, maxDaysAhead: 30 }

function slot(overrides: Partial<ExpediteDateSlot> = {}): ExpediteDateSlot {
	return {
		// Wednesday 9 December 2026, 08:00 Manila.
		startsAt: new Date("2026-12-09T00:00:00.000Z"),
		capacity: 5,
		bookedCount: 5,
		isDisabled: false,
		...overrides,
	}
}

function classify(slots: ExpediteDateSlot[], date = "2026-12-09", rules = RULES) {
	return classifyExpediteDate({ date, today: TODAY, now: NOW, slots, rules })
}

describe("classifyExpediteDate (RON-297, the one unavailable-date rule)", () => {
	it("calls a date with an open slot available, so it is booked normally, not expedited", () => {
		expect(classify([slot(), slot({ bookedCount: 3 })])).toEqual({
			status: "available",
			requestable: false,
			openSlotCount: 1,
		})
	})

	it("lets a fully booked date be requested", () => {
		expect(classify([slot(), slot()])).toEqual({
			status: "fully_booked",
			requestable: true,
			openSlotCount: 0,
		})
	})

	it("lets a date with no slots, and a closed (all disabled) date, be requested", () => {
		expect(classify([])).toMatchObject({ status: "no_slots", requestable: true })
		expect(classify([slot({ bookedCount: 0, isDisabled: true })])).toMatchObject({
			status: "closed",
			requestable: true,
		})
	})

	it("ignores disabled slots that still have room", () => {
		expect(classify([slot(), slot({ bookedCount: 0, isDisabled: true })])).toMatchObject({
			status: "fully_booked",
			requestable: true,
		})
	})

	it("treats slots inside the Expedite policy's short-notice window as not open", () => {
		const roomy = slot({ bookedCount: 1 })
		expect(classify([roomy]).status).toBe("available")
		// The slot starts 46 hours after NOW.
		expect(classify([roomy], "2026-12-09", { ...RULES, shortNoticeHours: 48 })).toMatchObject({
			status: "too_soon",
			requestable: true,
		})
		// Today, a slot that has already started does not count as open either.
		expect(
			classify([slot({ startsAt: new Date("2026-12-07T01:00:00.000Z"), bookedCount: 0 })], TODAY)
		).toMatchObject({ status: "too_soon", requestable: true })
	})

	it("refuses past dates and dates beyond the Expedite policy's horizon", () => {
		expect(classify([], "2026-12-06")).toEqual({
			status: "past",
			requestable: false,
			openSlotCount: 0,
		})
		expect(classify([], "2027-01-06").status).toBe("no_slots")
		expect(classify([], "2027-01-07")).toMatchObject({ status: "too_far", requestable: false })
	})

	it("makes nothing requestable while expedite requests are off", () => {
		expect(classify([slot()], "2026-12-09", { ...RULES, enabled: false })).toEqual({
			status: "fully_booked",
			requestable: false,
			openSlotCount: 0,
		})
	})

	it("counts whole days between dates", () => {
		expect(daysBetweenDates("2026-12-07", "2027-01-06")).toBe(30)
		expect(daysBetweenDates("2026-12-07", "2026-12-06")).toBe(-1)
	})
})
