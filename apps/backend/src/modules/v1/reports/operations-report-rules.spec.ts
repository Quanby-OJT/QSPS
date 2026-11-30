import { scheduleDailyTotals, type ScheduleSlotTotals } from "./operations-report-rules"

const dayOf = (value: Date) => value.toISOString().slice(0, 10)

function slot(startsAt: string, overrides: Partial<ScheduleSlotTotals> = {}): ScheduleSlotTotals {
	return {
		startsAt: new Date(startsAt),
		locationId: 1,
		serviceId: 1,
		location: "Manila",
		service: "Yellow fever",
		capacity: 10,
		booked: 4,
		attended: 3,
		noShow: 1,
		cancelled: 0,
		...overrides,
	}
}

describe("scheduleDailyTotals (RPT-3)", () => {
	it("adds the slots of one day, Location and Service together", () => {
		expect(
			scheduleDailyTotals([slot("2026-11-26T01:00:00Z"), slot("2026-11-26T05:00:00Z")], dayOf)
		).toEqual([
			{
				date: "2026-11-26",
				location: "Manila",
				service: "Yellow fever",
				capacity: 20,
				booked: 8,
				attended: 6,
				noShow: 2,
				cancelled: 0,
			},
		])
	})

	it("keeps different days, Locations and Services apart, in the order first seen", () => {
		const rows = scheduleDailyTotals(
			[
				slot("2026-11-26T01:00:00Z"),
				slot("2026-11-26T02:00:00Z", { locationId: 2, location: "Cebu" }),
				slot("2026-11-26T03:00:00Z", { serviceId: 2, service: "Cholera" }),
				slot("2026-11-27T01:00:00Z"),
			],
			dayOf
		)
		expect(rows.map(row => `${row.date} ${row.location} ${row.service}`)).toEqual([
			"2026-11-26 Manila Yellow fever",
			"2026-11-26 Cebu Yellow fever",
			"2026-11-26 Manila Cholera",
			"2026-11-27 Manila Yellow fever",
		])
	})

	it("keeps a slot with no bookings, so unused capacity shows", () => {
		expect(
			scheduleDailyTotals(
				[slot("2026-11-26T01:00:00Z", { booked: 0, attended: 0, noShow: 0 })],
				dayOf
			)[0]
		).toMatchObject({ capacity: 10, booked: 0 })
	})
})
