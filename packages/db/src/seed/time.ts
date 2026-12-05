/**
 * Asia/Manila calendar helpers for the demo seed. Manila has no daylight
 * saving time, so it is always UTC+8. Every timestamp the seed writes is UTC.
 */

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** A Manila calendar day. `month` is 1-12. */
export interface ManilaDay {
	year: number
	month: number
	day: number
}

export function manilaDayOf(instant: Date): ManilaDay {
	const shifted = new Date(instant.getTime() + MANILA_OFFSET_MS)
	return {
		year: shifted.getUTCFullYear(),
		month: shifted.getUTCMonth() + 1,
		day: shifted.getUTCDate(),
	}
}

/** The UTC instant of a Manila wall-clock time. */
export function manilaTime(day: ManilaDay, hour: number, minute = 0): Date {
	return new Date(Date.UTC(day.year, day.month - 1, day.day, hour, minute) - MANILA_OFFSET_MS)
}

export function addDays(day: ManilaDay, days: number): ManilaDay {
	const base = new Date(Date.UTC(day.year, day.month - 1, day.day) + days * DAY_MS)
	return { year: base.getUTCFullYear(), month: base.getUTCMonth() + 1, day: base.getUTCDate() }
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: ManilaDay): number {
	return new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay()
}

export function isoDate(day: ManilaDay): string {
	return `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`
}

/** YYMMDD, as used in booking references and receipt numbers. */
export function yymmdd(day: ManilaDay): string {
	return isoDate(day).slice(2).replaceAll("-", "")
}

/** The last day of the month after `day`'s month. */
export function endOfNextMonth(day: ManilaDay): ManilaDay {
	const firstOfMonthAfterNext = new Date(Date.UTC(day.year, day.month + 1, 1))
	return addDays(
		{
			year: firstOfMonthAfterNext.getUTCFullYear(),
			month: firstOfMonthAfterNext.getUTCMonth() + 1,
			day: 1,
		},
		-1
	)
}

export function daysBetween(from: ManilaDay, to: ManilaDay): number {
	return Math.round(
		(Date.UTC(to.year, to.month - 1, to.day) - Date.UTC(from.year, from.month - 1, from.day)) /
			DAY_MS
	)
}
