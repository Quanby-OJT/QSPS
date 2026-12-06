/**
 * RON-297 (TOR R088, R111): which dates a client may ask for through
 * Expedite Booking. This is the one place the rule lives. The backend uses it
 * for the date calendar (`GET /expedite/dates`) and for the 409 safety net of
 * `POST /expedite/requests`; clients (web now, mobile in RON-264) read the
 * calendar instead of repeating it.
 *
 * A date, for one Service at one Location, is one of:
 *
 * - `available`: at least one slot is open for normal booking. A slot is open
 *   when it is not disabled, has room (`booked_count < capacity`) and starts
 *   after the short-notice cutoff (now plus `booking.expedite_short_notice_hours`).
 *   Not requestable: book it normally (the API answers 409).
 * - `fully_booked`: slots exist and are enabled, but every one is full.
 * - `too_soon`: an enabled slot still has room, but only in slots that have
 *   started or start before the short-notice cutoff.
 * - `closed`: every slot that day is disabled (a blocked date or a closed station).
 * - `no_slots`: no slot was generated that day (weekends, beyond the published schedule).
 * - `past`: before today (Manila). Not requestable.
 * - `too_far`: more than `booking.expedite_max_days_ahead` days after today. Not requestable.
 *
 * `fully_booked`, `too_soon`, `closed` and `no_slots` are the unavailable
 * dates: requestable while `booking.expedite_enabled` is on. The three
 * numbers come from the Expedite Policy (ADM-6 keys), never from code.
 */

/** Every date status, in the order the calendar legend shows them. */
export const EXPEDITE_DATE_STATUSES = [
	"available",
	"fully_booked",
	"too_soon",
	"closed",
	"no_slots",
	"past",
	"too_far",
] as const

export type ExpediteDateStatus = (typeof EXPEDITE_DATE_STATUSES)[number]

/** The statuses that make a date unavailable, so an expedite request may be sent for it. */
export const UNAVAILABLE_EXPEDITE_DATE_STATUSES: readonly ExpediteDateStatus[] = [
	"fully_booked",
	"too_soon",
	"closed",
	"no_slots",
]

/** The Expedite Policy values the rule reads (R111). */
export interface ExpediteDateRules {
	/** `booking.expedite_enabled` */
	enabled: boolean
	/** `booking.expedite_short_notice_hours`: slots starting sooner do not count as open. */
	shortNoticeHours: number
	/** `booking.expedite_max_days_ahead`: the latest date a client may ask for, in days after today. */
	maxDaysAhead: number
}

/** The slot fields the rule reads. */
export interface ExpediteDateSlot {
	startsAt: Date
	capacity: number
	bookedCount: number
	isDisabled: boolean
}

export interface ExpediteDateVerdict {
	status: ExpediteDateStatus
	/** Whether an expedite request may be sent for this date now. */
	requestable: boolean
	/** Slots still open for normal booking (0 unless `available`). */
	openSlotCount: number
}

const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 86_400_000

/** Whole days from one "YYYY-MM-DD" date to another (negative when `to` is earlier). */
export function daysBetweenDates(from: string, to: string): number {
	const toMs = (date: string) => {
		const [year = 0, month = 1, day = 1] = date.split("-").map(Number)
		return Date.UTC(year, month - 1, day)
	}
	return Math.round((toMs(to) - toMs(from)) / MS_PER_DAY)
}

/** Slots starting at or before this instant are too soon to count as open. */
export function expediteShortNoticeCutoff(now: Date, shortNoticeHours: number): Date {
	return new Date(now.getTime() + Math.max(0, shortNoticeHours) * MS_PER_HOUR)
}

/** Whether a slot can still be booked normally, as the expedite rule sees it. */
export function isSlotOpenForBooking(slot: ExpediteDateSlot, cutoff: Date): boolean {
	return (
		!slot.isDisabled &&
		slot.bookedCount < slot.capacity &&
		slot.startsAt.getTime() > cutoff.getTime()
	)
}

/**
 * Classify one date. `slots` are that date's slots for one Service at one
 * Location (any order); `today` is the Manila date of `now`.
 */
export function classifyExpediteDate(input: {
	date: string
	today: string
	now: Date
	slots: readonly ExpediteDateSlot[]
	rules: ExpediteDateRules
}): ExpediteDateVerdict {
	const { date, today, now, slots, rules } = input
	const notRequestable = (status: ExpediteDateStatus, openSlotCount = 0) => ({
		status,
		requestable: false,
		openSlotCount,
	})

	if (date < today) return notRequestable("past")
	if (daysBetweenDates(today, date) > rules.maxDaysAhead) return notRequestable("too_far")

	const cutoff = expediteShortNoticeCutoff(now, rules.shortNoticeHours)
	const openSlotCount = slots.filter(slot => isSlotOpenForBooking(slot, cutoff)).length
	if (openSlotCount > 0) return notRequestable("available", openSlotCount)

	const enabled = slots.filter(slot => !slot.isDisabled)
	let status: ExpediteDateStatus
	if (slots.length === 0) status = "no_slots"
	else if (enabled.length === 0) status = "closed"
	else if (enabled.some(slot => slot.bookedCount < slot.capacity)) status = "too_soon"
	else status = "fully_booked"

	return { status, requestable: rules.enabled, openSlotCount: 0 }
}

/** Short words for the calendar. */
export const EXPEDITE_DATE_STATUS_LABELS: Record<ExpediteDateStatus, string> = {
	available: "Available",
	fully_booked: "Fully booked",
	too_soon: "Too soon to book",
	closed: "Closed",
	no_slots: "No schedule",
	past: "Past",
	too_far: "Too far ahead",
}
