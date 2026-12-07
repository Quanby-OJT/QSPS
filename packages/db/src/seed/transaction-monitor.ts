import { inArray, like } from "drizzle-orm"

import { auditLog, bookings, documentSequences } from "../schema.js"
import { SEED_USER_AGENT_PREFIX, writeSeedAuditEntries } from "./audit.js"
import type { SeedContext, SeedModule } from "./context.js"
import { BASE_ADMIN_ID, DEMO_LOCATION_CODES } from "./reference.js"
import { addDays, isoDate, manilaTime, weekday, type ManilaDay } from "./time.js"
import {
	applyDocumentSequences,
	applySlotIncrements,
	bookingReference,
	loadRun,
	writeBooking,
	type BookingPlan,
	type GatewayChannel,
	type ItemPlan,
	type PaymentPlan,
	type Run,
} from "./transactions.js"
import { DEMO_STAFF_IDS } from "./users.js"

/**
 * RON-294: Transaction monitor data for TOR R033-R035 (every transaction with
 * its user, action, date and time; search and filters; PDF/CSV export).
 *
 * RON-283's history (`transactions.ts`) already gives ~800 bookings over 13
 * months at Manila, Cebu, Davao and Clark. This module adds only what it
 * lacks, through the same `writeBooking`:
 *
 * - KNOWN: a fixed, documented set (docs/seed/README.md, "Transaction
 *   monitor") with fixed Manila timestamps, so their reference numbers never
 *   change. Written once per database (found again by reference number).
 * - COVERAGE: Landbank Link.Biz payments, `initiated` and `pending` payments,
 *   reschedules (client and staff) and check-ins, spread over the last ~6
 *   months at all four stations. Generated once, relative to the first run.
 * - TODAY: a few bookings made earlier today, keyed by the day, so the
 *   "today" and "this week" filters have rows after any later re-seed. A
 *   second run on the same day adds nothing.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Item times the history never uses (it books 08-10 and 13-15), so no slot is shared. */
const MONITOR_ITEM_HOURS = [11, 16] as const

const STAFF = DEMO_STAFF_IDS
const CLIENT = {
	verified: "demo-client-verified",
	mobile: "demo-client-mobile",
	mfa: "demo-client-mfa",
	history: (n: number) => `demo-client-${String(n).padStart(2, "0")}`,
}

/** A Manila wall-clock instant, `YYYY-MM-DD` and `HH:MM`. */
function manila(date: string, time: string): Date {
	return new Date(`${date}T${time}:00+08:00`)
}

function gateway(channel: GatewayChannel, status: PaymentPlan["status"], at: Date): PaymentPlan {
	return { kind: "gateway", channel, status, at }
}

/**
 * The documented transactions. Their timestamps are fixed (June to early
 * December 2026) so the reference numbers in the README stay true; they are
 * inside the 13-month history window and cover "this month", "past month"
 * and older ranges as of the demo (December 2026).
 */
export function knownTransactionPlans(): BookingPlan[] {
	return [
		{
			key: "monitor:known:KT01",
			createdAt: manila("2026-06-15", "09:12"),
			clientId: CLIENT.verified,
			createdBy: CLIENT.verified,
			kind: "regular",
			status: "completed",
			locationCode: "MNL",
			items: [{ serviceCode: "YV-FAX", startsAt: manila("2026-06-22", "11:00"), status: "issued" }],
			payments: [gateway("gcash", "succeeded", manila("2026-06-15", "09:18"))],
		},
		{
			key: "monitor:known:KT02",
			createdAt: manila("2026-07-14", "14:37"),
			clientId: CLIENT.history(1),
			createdBy: CLIENT.history(1),
			kind: "regular",
			status: "completed",
			locationCode: "CEB",
			items: [
				{ serviceCode: "PHYSICAL-EXAM", startsAt: manila("2026-07-21", "11:00"), status: "issued" },
			],
			payments: [gateway("maya", "succeeded", manila("2026-07-14", "14:44"))],
		},
		{
			key: "monitor:known:KT03",
			createdAt: manila("2026-08-18", "10:05"),
			clientId: CLIENT.history(2),
			createdBy: CLIENT.history(2),
			kind: "regular",
			status: "refunded",
			locationCode: "DVO",
			items: [{ serviceCode: "YV-FAX", startsAt: manila("2026-08-25", "16:00"), status: "booked" }],
			payments: [gateway("card", "refunded", manila("2026-08-18", "10:11"))],
			refund: {
				kind: "refund",
				status: "settled",
				at: manila("2026-08-20", "09:00"),
				reason: "Demo: client's travel was cancelled",
				onPayment: true,
			},
		},
		{
			key: "monitor:known:KT04",
			createdAt: manila("2026-09-22", "16:48"),
			clientId: CLIENT.history(3),
			createdBy: CLIENT.history(3),
			kind: "regular",
			status: "completed",
			locationCode: "CRK",
			items: [
				{
					serviceCode: "SANITARY-PERMIT",
					startsAt: manila("2026-09-29", "11:00"),
					status: "issued",
				},
			],
			payments: [gateway("linkbiz", "succeeded", manila("2026-09-22", "16:55"))],
		},
		{
			key: "monitor:known:KT05",
			createdAt: manila("2026-10-06", "10:18"),
			clientId: CLIENT.history(4),
			createdBy: STAFF.processingMnl,
			kind: "walk-in",
			status: "completed",
			locationCode: "MNL",
			payOnsite: true,
			items: [{ serviceCode: "YV-FAX", startsAt: manila("2026-10-06", "11:00"), status: "issued" }],
			payments: [
				{
					kind: "onsite",
					status: "succeeded",
					at: manila("2026-10-06", "10:25"),
					tender: "cash",
					collectedBy: STAFF.cashierByLocation.MNL,
				},
			],
		},
		{
			key: "monitor:known:KT06",
			createdAt: manila("2026-10-20", "19:03"),
			clientId: CLIENT.history(5),
			createdBy: CLIENT.history(5),
			kind: "regular",
			status: "cancelled",
			locationCode: "MNL",
			payOnsite: true,
			cancelReason: "client_cancelled",
			cancelledAt: manila("2026-10-21", "07:30"),
			items: [
				{ serviceCode: "MENINGO-VAX", startsAt: manila("2026-10-28", "16:00"), status: "booked" },
			],
			payments: [],
		},
		{
			key: "monitor:known:KT07",
			createdAt: manila("2026-11-10", "11:30"),
			clientId: CLIENT.history(6),
			createdBy: CLIENT.history(6),
			kind: "regular",
			status: "completed",
			locationCode: "CEB",
			items: [
				{
					serviceCode: "YV-FAX",
					startsAt: manila("2026-11-19", "16:00"),
					status: "issued",
					rescheduled: {
						fromStartsAt: manila("2026-11-17", "11:00"),
						at: manila("2026-11-12", "20:15"),
						by: "client",
					},
				},
			],
			payments: [gateway("gcash", "succeeded", manila("2026-11-10", "11:36"))],
		},
		{
			key: "monitor:known:KT08",
			createdAt: manila("2026-11-24", "07:45"),
			clientId: CLIENT.history(7),
			createdBy: CLIENT.history(7),
			kind: "regular",
			status: "paid",
			locationCode: "MNL",
			items: [
				{
					serviceCode: "PHYSICAL-EXAM",
					startsAt: manila("2026-12-03", "11:00"),
					status: "checked_in",
					rescheduled: {
						fromStartsAt: manila("2026-11-27", "11:00"),
						at: manila("2026-11-26", "15:40"),
						by: "staff",
						staffId: STAFF.processingMnl,
					},
				},
			],
			payments: [
				gateway("linkbiz", "failed", manila("2026-11-24", "07:50")),
				gateway("card", "succeeded", manila("2026-11-24", "07:58")),
			],
		},
		{
			key: "monitor:known:KT09",
			createdAt: manila("2026-12-01", "13:15"),
			clientId: CLIENT.history(8),
			createdBy: CLIENT.history(8),
			kind: "regular",
			status: "forfeited",
			locationCode: "DVO",
			items: [
				{
					serviceCode: "FOOD-SAFETY-SEMINAR",
					startsAt: manila("2026-12-02", "16:00"),
					status: "no_show",
				},
			],
			payments: [gateway("maya", "succeeded", manila("2026-12-01", "13:21"))],
			refund: {
				kind: "forfeiture",
				status: "approved",
				at: manila("2026-12-03", "09:10"),
				reason: "Demo: client did not arrive (no-show)",
			},
		},
		{
			key: "monitor:known:KT10",
			createdAt: manila("2026-12-02", "22:10"),
			clientId: CLIENT.history(9),
			createdBy: CLIENT.history(9),
			kind: "regular",
			status: "cancelled",
			locationCode: "CRK",
			cancelReason: "hold_expired",
			cancelledAt: manila("2026-12-02", "23:10"),
			items: [
				{ serviceCode: "WATER-TESTING", startsAt: manila("2026-12-04", "11:00"), status: "booked" },
			],
			payments: [gateway("linkbiz", "pending", manila("2026-12-02", "22:14"))],
		},
		{
			key: "monitor:known:KT11",
			createdAt: manila("2026-12-03", "21:40"),
			clientId: CLIENT.history(10),
			createdBy: CLIENT.history(10),
			kind: "regular",
			status: "cancelled",
			locationCode: "MNL",
			cancelReason: "hold_expired",
			cancelledAt: manila("2026-12-03", "22:40"),
			items: [{ serviceCode: "YV-FAX", startsAt: manila("2026-12-04", "16:00"), status: "booked" }],
			payments: [gateway("card", "initiated", manila("2026-12-03", "21:42"))],
		},
		{
			key: "monitor:known:KT12",
			createdAt: manila("2026-12-04", "08:05"),
			clientId: CLIENT.mobile,
			createdBy: CLIENT.mobile,
			kind: "regular",
			status: "refund_requested",
			locationCode: "MNL",
			items: [
				{ serviceCode: "MENINGO-VAX", startsAt: manila("2026-12-04", "16:00"), status: "booked" },
			],
			payments: [gateway("gcash", "succeeded", manila("2026-12-04", "08:09"))],
			refund: {
				kind: "refund",
				status: "requested",
				at: manila("2026-12-04", "10:30"),
				reason: "Demo: travel plans changed",
				onPayment: true,
			},
		},
		{
			key: "monitor:known:KT13",
			createdAt: manila("2026-11-05", "08:05"),
			clientId: CLIENT.history(11),
			createdBy: BASE_ADMIN_ID,
			kind: "vip",
			status: "completed",
			locationCode: "MNL",
			payOnsite: true,
			vipJustification: "Demo: official delegation, approved by the station head",
			items: [{ serviceCode: "YV-FAX", startsAt: manila("2026-11-05", "11:00"), status: "issued" }],
			payments: [
				{
					kind: "onsite",
					status: "succeeded",
					at: manila("2026-11-05", "10:40"),
					tender: "check",
					collectedBy: STAFF.cashierByLocation.MNL,
				},
			],
		},
	]
}

type CoverageScenario =
	| "issued"
	| "client_reschedule"
	| "staff_reschedule"
	| "checked_in"
	| "abandoned_checkout"
	| "stuck_pending"
	| "failed_then_paid"
	| "refunded"

const COVERAGE_SCENARIOS: readonly CoverageScenario[] = [
	"issued",
	"client_reschedule",
	"abandoned_checkout",
	"staff_reschedule",
	"stuck_pending",
	"checked_in",
	"failed_then_paid",
	"refunded",
]
/** Onsite is the cashier; the rest are the demo gateways. Link.Biz is new to the history. */
const COVERAGE_CHANNELS: ReadonlyArray<GatewayChannel | "onsite"> = [
	"linkbiz",
	"gcash",
	"linkbiz",
	"maya",
	"onsite",
	"card",
]
const COVERAGE_SERVICES = ["YV-FAX", "PHYSICAL-EXAM", "MENINGO-VAX", "SANITARY-PERMIT"] as const
const COVERAGE_CREATED_HOURS = [7, 9, 11, 13, 15, 17, 19, 21] as const
const COVERAGE_COUNT = 24

function previousWeekday(day: ManilaDay): ManilaDay {
	let result = day
	while (weekday(result) === 0 || weekday(result) === 6) result = addDays(result, -1)
	return result
}

/** One booking per week over the last ~24 weeks, cycling scenario, channel and station. */
export function coveragePlans(run: Pick<Run, "today">): BookingPlan[] {
	const plans: BookingPlan[] = []
	for (let index = 0; index < COVERAGE_COUNT; index += 1) {
		const day = previousWeekday(addDays(run.today, -(8 + index * 7)))
		const scenario = COVERAGE_SCENARIOS[index % COVERAGE_SCENARIOS.length] ?? "issued"
		const channel = COVERAGE_CHANNELS[index % COVERAGE_CHANNELS.length] ?? "gcash"
		const locationCode = DEMO_LOCATION_CODES[index % DEMO_LOCATION_CODES.length] ?? "MNL"
		const serviceCode = COVERAGE_SERVICES[index % COVERAGE_SERVICES.length] ?? "YV-FAX"
		const clientId = CLIENT.history(12 + (index % 13))
		const createdAt = manilaTime(
			day,
			COVERAGE_CREATED_HOURS[index % COVERAGE_CREATED_HOURS.length] ?? 9,
			(index * 13) % 60
		)
		const serviceDay = previousWeekday(addDays(day, 5))
		const startsAt = manilaTime(serviceDay, MONITOR_ITEM_HOURS[index % 2] ?? 11)
		const paidAt = new Date(createdAt.getTime() + 6 * MINUTE)
		const paid: PaymentPlan =
			channel === "onsite"
				? {
						kind: "onsite",
						status: "succeeded",
						at: new Date(startsAt.getTime() - 20 * MINUTE),
						tender: index % 3 === 0 ? "card" : "cash",
						collectedBy: STAFF.cashierByLocation[locationCode],
					}
				: gateway(channel, "succeeded", paidAt)
		const online: GatewayChannel = channel === "onsite" ? "linkbiz" : channel
		const item: ItemPlan = { serviceCode, startsAt, status: "issued" }
		const base: BookingPlan = {
			key: `monitor:coverage:${index}`,
			createdAt,
			clientId,
			createdBy: clientId,
			kind: "regular",
			status: "completed",
			locationCode,
			payOnsite: channel === "onsite",
			items: [item],
			payments: [paid],
		}
		const moved = {
			fromStartsAt: manilaTime(previousWeekday(addDays(serviceDay, -1)), 11),
			at: new Date(createdAt.getTime() + DAY + 2 * HOUR),
		}
		switch (scenario) {
			case "issued":
				plans.push(base)
				break
			case "client_reschedule":
				plans.push({
					...base,
					items: [{ ...item, rescheduled: { ...moved, by: "client" } }],
				})
				break
			case "staff_reschedule":
				plans.push({
					...base,
					items: [
						{
							...item,
							rescheduled: {
								...moved,
								by: "staff",
								staffId:
									locationCode === "MNL" || locationCode === "CEB"
										? STAFF.processingMnlCeb
										: BASE_ADMIN_ID,
							},
						},
					],
				})
				break
			case "checked_in":
				plans.push({
					...base,
					status: "paid",
					items: [{ serviceCode, startsAt, status: "checked_in" }],
				})
				break
			case "abandoned_checkout":
				plans.push({
					...base,
					status: "cancelled",
					payOnsite: false,
					cancelReason: "hold_expired",
					cancelledAt: new Date(createdAt.getTime() + HOUR),
					items: [{ serviceCode, startsAt, status: "booked" }],
					payments: [gateway(online, "initiated", new Date(createdAt.getTime() + 2 * MINUTE))],
				})
				break
			case "stuck_pending":
				plans.push({
					...base,
					status: "cancelled",
					payOnsite: false,
					cancelReason: "hold_expired",
					cancelledAt: new Date(createdAt.getTime() + HOUR),
					items: [{ serviceCode, startsAt, status: "booked" }],
					payments: [gateway(online, "pending", new Date(createdAt.getTime() + 4 * MINUTE))],
				})
				break
			case "failed_then_paid":
				plans.push({
					...base,
					payOnsite: false,
					payments: [
						gateway(online, "failed", new Date(createdAt.getTime() + 2 * MINUTE)),
						gateway(online === "gcash" ? "maya" : "gcash", "succeeded", paidAt),
					],
				})
				break
			case "refunded":
				plans.push({
					...base,
					status: "refunded",
					items: [{ serviceCode, startsAt, status: "booked" }],
					payments: [{ ...paid, status: "refunded" }],
					refund: {
						kind: "refund",
						status: "settled",
						at: new Date(createdAt.getTime() + DAY),
						reason: "Demo: client's travel was cancelled",
						onPayment: true,
					},
				})
				break
		}
	}
	return plans
}

/**
 * Made earlier today (Manila), keyed by the day. Items sit at 07:00 today,
 * an hour no client slot uses, so no bookable slot fills up.
 */
export function todayPlans(run: Pick<Run, "today" | "now">): BookingPlan[] {
	const day = isoDate(run.today)
	const startOfToday = manilaTime(run.today, 0)
	const at = (minutesAgo: number) =>
		new Date(Math.max(run.now.getTime() - minutesAgo * MINUTE, startOfToday.getTime() + MINUTE))
	const startsAt = manilaTime(run.today, 7)
	const plan = (
		index: number,
		locationCode: string,
		minutesAgo: number,
		rest: Pick<BookingPlan, "status" | "payments"> & Partial<BookingPlan>
	): BookingPlan => {
		const clientId = CLIENT.history(13 + index)
		return {
			key: `monitor:day:${day}:${index}`,
			createdAt: at(minutesAgo),
			clientId,
			createdBy: clientId,
			kind: "regular",
			locationCode,
			items: [{ serviceCode: "YV-FAX", startsAt, status: "booked" }],
			...rest,
		}
	}
	return [
		plan(0, "MNL", 95, { status: "pending_payment", payOnsite: true, payments: [] }),
		plan(1, "CEB", 80, {
			status: "paid",
			payments: [gateway("linkbiz", "succeeded", at(76))],
		}),
		plan(2, "DVO", 60, {
			status: "paid",
			kind: "walk-in",
			createdBy: STAFF.cashierByLocation.DVO,
			payOnsite: true,
			payments: [
				{
					kind: "onsite",
					status: "succeeded",
					at: at(55),
					tender: "cash",
					collectedBy: STAFF.cashierByLocation.DVO,
				},
			],
		}),
		plan(3, "CRK", 40, {
			status: "cancelled",
			payOnsite: true,
			cancelReason: "client_cancelled",
			cancelledAt: at(20),
			payments: [],
		}),
		plan(4, "MNL", 15, {
			status: "pending_payment",
			holdExpiresAt: new Date(run.now.getTime() + 45 * MINUTE),
			payments: [gateway("maya", "initiated", at(13))],
		}),
	]
}

/**
 * Demo flow 3.7 (CRT-6): a Manila Food Safety seminar this morning at 08:00
 * with a roster worth showing on /seminars. Keyed by the day, like the TODAY
 * plans, so a re-seed on demo day gives that day a full session.
 *
 * Ten attendees: three certified (issued), two marked present and ready to
 * certify (cleared), one absent (no_show), three paid and not yet marked
 * (booked), and one who has not paid (pending_payment).
 */
export function seminarRosterPlans(run: Pick<Run, "today" | "now">): BookingPlan[] {
	const day = isoDate(run.today)
	const startsAt = manilaTime(run.today, 8)
	const booked = (daysBefore: number) =>
		new Date(manilaTime(run.today, 10).getTime() - daysBefore * DAY)
	const roster: Array<{ status: ItemPlan["status"]; paid: boolean }> = [
		{ status: "issued", paid: true },
		{ status: "issued", paid: true },
		{ status: "issued", paid: true },
		{ status: "cleared", paid: true },
		{ status: "cleared", paid: true },
		{ status: "no_show", paid: true },
		{ status: "booked", paid: true },
		{ status: "booked", paid: true },
		{ status: "booked", paid: true },
		{ status: "booked", paid: false },
	]
	const channels: GatewayChannel[] = ["gcash", "maya", "card", "linkbiz"]
	return roster.map(({ status, paid }, index) => {
		const clientId = CLIENT.history(index + 1)
		const createdAt = booked(2 + (index % 5))
		return {
			key: `seminar:day:${day}:${index}`,
			createdAt,
			clientId,
			createdBy: clientId,
			kind: "regular",
			locationCode: "MNL",
			items: [{ serviceCode: "FOOD-SAFETY-SEMINAR", startsAt, status }],
			status: paid ? "paid" : "pending_payment",
			payOnsite: !paid,
			payments: paid
				? [
						gateway(
							channels[index % channels.length] ?? "gcash",
							"succeeded",
							new Date(createdAt.getTime() + 6 * MINUTE)
						),
					]
				: [],
		}
	})
}

async function existingReferences(run: Run, references: string[]): Promise<Set<string>> {
	if (references.length === 0) return new Set()
	const rows = await run.tx
		.select({ referenceNumber: bookings.referenceNumber })
		.from(bookings)
		.where(inArray(bookings.referenceNumber, references))
	return new Set(rows.map(row => row.referenceNumber))
}

/** Document numbers continue from the sequences the history moved on. */
async function loadDocumentNumbers(run: Run): Promise<void> {
	const rows = await run.tx.select().from(documentSequences)
	for (const row of rows) {
		run.documentNumbers.set(`${row.documentType}:${row.locationId}`, row.nextNumber - 1)
	}
}

/** Writes the plans whose reference is not there yet, all timestamps in the past. */
async function writeMissing(run: Run, plans: BookingPlan[]): Promise<string[]> {
	const existing = await existingReferences(
		run,
		plans.map(plan => bookingReference(plan))
	)
	const written: string[] = []
	for (const plan of plans) {
		const reference = bookingReference(plan)
		if (existing.has(reference)) continue
		if (plan.createdAt.getTime() > run.now.getTime()) continue
		await writeBooking(run, plan)
		written.push(reference)
	}
	return written
}

export const transactionMonitorModule: SeedModule = {
	name: "transaction-monitor",
	async run(context: SeedContext) {
		const { tx, summary } = context
		const run = await loadRun(context, "qsps-demo-transaction-monitor-v1")
		run.revokeNextDocument = false
		await loadDocumentNumbers(run)

		const known = await writeMissing(run, knownTransactionPlans())

		// Coverage is generated once: its first booking's audit row marks it.
		const [coverageMarker] = await tx
			.select({ id: auditLog.id })
			.from(auditLog)
			.where(like(auditLog.userAgent, `${SEED_USER_AGENT_PREFIX}booking.create:monitor:coverage:%`))
			.limit(1)
		const coverage = coverageMarker ? [] : await writeMissing(run, coveragePlans(run))
		const today = await writeMissing(run, todayPlans(run))
		const seminar = await writeMissing(run, seminarRosterPlans(run))

		await applySlotIncrements(run)
		await applyDocumentSequences(run)
		const audit = await writeSeedAuditEntries(tx, run.audit)

		summary["transaction monitor: known"] =
			known.length > 0 ? `${known.length} written` : "already present"
		summary["transaction monitor: coverage"] = coverageMarker
			? "already present"
			: `${coverage.length} written`
		summary["transaction monitor: today"] = `${today.length} written`
		summary["seminar roster: today 08:00 Manila"] = `${seminar.length} written`
		summary["transaction monitor: audit entries"] = audit
	},
}
