/** One schedule slot's totals, as the schedule report query returns them. */
export interface ScheduleSlotTotals {
	startsAt: Date
	locationId: number
	serviceId: number
	location: string
	service: string
	capacity: number
	booked: number
	attended: number
	noShow: number
	cancelled: number
}

export type ScheduleDayTotals = Omit<
	ScheduleSlotTotals,
	"startsAt" | "locationId" | "serviceId"
> & {
	date: string
}

/**
 * RPT-3: adds slot rows into one row per Manila day, Location and Service, in
 * the order first seen (the query orders slots by start time).
 */
export function scheduleDailyTotals(
	rows: readonly ScheduleSlotTotals[],
	manilaDateOf: (value: Date) => string
): ScheduleDayTotals[] {
	const daily = new Map<string, ScheduleDayTotals>()
	for (const row of rows) {
		const date = manilaDateOf(row.startsAt)
		const key = `${date}:${row.locationId}:${row.serviceId}`
		const existing = daily.get(key)
		if (existing) {
			existing.capacity += row.capacity
			existing.booked += row.booked
			existing.attended += row.attended
			existing.noShow += row.noShow
			existing.cancelled += row.cancelled
		} else {
			daily.set(key, {
				date,
				location: row.location,
				service: row.service,
				capacity: row.capacity,
				booked: row.booked,
				attended: row.attended,
				noShow: row.noShow,
				cancelled: row.cancelled,
			})
		}
	}
	return [...daily.values()]
}
