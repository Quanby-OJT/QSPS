import { desc, eq, sql } from "drizzle-orm"

import { bookings, demoSmsMessages } from "../schema.js"
import type { SeedModule } from "./context.js"
import { DEMO_CLIENTS } from "./users.js"

/**
 * Integration (section 9 item 6): the Demo SMS inbox (WT-D, RON-289) should
 * not be empty when a demo starts. With DEMO_MODE on and an empty inbox, two
 * sample messages are written for the verified-mobile demo client, in the
 * shapes the API sends (notification worker: "<event>. Reference: <ref>").
 * Real OTPs (sign-in codes, mobile verification) land in the same inbox when
 * requested during the demo, through the demo SMS adapter; none is seeded, so
 * the inbox never shows a code that does not work.
 *
 * Idempotent: once the inbox has any message, nothing is written.
 */

/** Same mask the adapter uses when SMS_SENDER_NAME is unset (packages/auth DEMO_SMS_DEFAULT_SENDER). */
const DEMO_SMS_SENDER = "QSPS"

const HOUR = 60 * 60 * 1000

export const MOBILE_CLIENT_ID = "demo-client-mobile"

export const demoSmsModule: SeedModule = {
	name: "demo-sms",
	async run({ tx, plan, now, summary }) {
		if (!plan.demoMode) {
			summary["demo sms: sample messages"] = "skipped (DEMO_MODE off)"
			return
		}
		const [existing] = await tx
			.select({ count: sql<number>`count(*)::int` })
			.from(demoSmsMessages)
		if ((existing?.count ?? 0) > 0) {
			summary["demo sms: sample messages"] = 0
			return
		}

		const client = DEMO_CLIENTS.find(candidate => candidate.id === MOBILE_CLIENT_ID)
		if (!client?.mobile) throw new Error("The verified-mobile demo client has no mobile number")

		const [booking] = await tx
			.select({ referenceNumber: bookings.referenceNumber })
			.from(bookings)
			.where(eq(bookings.clientId, MOBILE_CLIENT_ID))
			.orderBy(desc(bookings.createdAt))
			.limit(1)

		const written = await tx
			.insert(demoSmsMessages)
			.values([
				{
					recipient: client.mobile,
					sender: DEMO_SMS_SENDER,
					body: "QSPS: your mobile number is verified. Booking and payment updates will be sent here.",
					createdAt: new Date(now.getTime() - 2 * HOUR),
				},
				{
					recipient: client.mobile,
					sender: DEMO_SMS_SENDER,
					body: booking
						? `Payment received. Reference: ${booking.referenceNumber}`
						: "QSPS: reminder - bring a valid ID to your appointment.",
					createdAt: new Date(now.getTime() - HOUR),
				},
			])
			.returning({ id: demoSmsMessages.id })
		summary["demo sms: sample messages"] = written.length
	},
}
