import type { DBClient } from "@repo/db/client"
import { demoSmsMessages } from "@repo/db/schema"

import type { SmsSender } from "./http-sms.sender.js"

/** Mask used when DEMO_MODE is on and SMS_SENDER_NAME is missing or invalid. */
export const DEMO_SMS_DEFAULT_SENDER = "QSPS"

/**
 * RON-289 (TOR R066, demo only): stores each message in `demo_sms_messages`
 * for the Demo SMS inbox instead of sending it. It makes no network call, so
 * nothing reaches a real phone.
 */
export class DemoSmsSender implements SmsSender {
	constructor(
		private readonly db: Pick<DBClient, "insert">,
		readonly sender: string
	) {}

	async send(to: string, text: string): Promise<void> {
		await this.db.insert(demoSmsMessages).values({ recipient: to, sender: this.sender, body: text })
	}
}
