import { BUSINESS_TIMEZONE } from "@repo/contracts"

// One place for number and date text (UI-2, audit B9): en-PH, Manila time.
const LOCALE = "en-PH"

const number = new Intl.NumberFormat(LOCALE)
const dateTime = new Intl.DateTimeFormat(LOCALE, {
	timeZone: BUSINESS_TIMEZONE,
	dateStyle: "medium",
	timeStyle: "short",
})
// Date-only values ("2026-12-01", a birth date) have no time zone: read them as UTC
// so they never shift a day.
const dateOnly = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", dateStyle: "medium" })
const manilaDay = new Intl.DateTimeFormat("en-CA", {
	timeZone: BUSINESS_TIMEZONE,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
})

/** "1,234.5" */
export function formatNumber(value: number): string {
	return number.format(value)
}

/** An instant as "Nov 24, 2026, 10:05 AM" in Manila time. */
export function formatDateTime(value: Date | string): string {
	return dateTime.format(new Date(value))
}

/** A "YYYY-MM-DD" value (or a Date at UTC midnight) as "Dec 1, 2026", never shifted by time zone. */
export function formatDateOnly(value: Date | string): string {
	return dateOnly.format(typeof value === "string" ? new Date(`${value}T00:00:00Z`) : value)
}

/** The Manila calendar day of an instant, as "YYYY-MM-DD". (en-CA only because it prints that shape.) */
export function manilaDateKey(instant: Date = new Date()): string {
	return manilaDay.format(instant)
}
