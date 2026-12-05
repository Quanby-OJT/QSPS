import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { desc, eq } from "drizzle-orm"

import { demoSmsSenderName, isDemoMode, normalizeSmsNumber } from "@repo/auth/sms"
import type { DemoSmsInbox, ListDemoSmsRequest } from "@repo/contracts"
import { demoSmsMessages } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

const DEFAULT_LIMIT = 50

/**
 * RON-289 (TOR R066, demo only): reads what the demo SMS adapter recorded.
 * Answers 404 unless DEMO_MODE is on, so a real deployment shows no trace of
 * the inbox even to an account that holds the permission.
 */
@Injectable()
export class DemoSmsService {
	async inbox(
		input: ListDemoSmsRequest,
		environment: NodeJS.ProcessEnv = process.env
	): Promise<DemoSmsInbox> {
		if (!isDemoMode(environment)) throw new ORPCError("NOT_FOUND", { message: "Not found" })

		let recipient: string | null = null
		if (input.recipient) {
			recipient = normalizeSmsNumber(input.recipient)
			if (!recipient) {
				throw new ORPCError("BAD_REQUEST", {
					message: "Enter a valid mobile number, like 09171234567 or +639171234567",
				})
			}
		}

		const rows = await db
			.select()
			.from(demoSmsMessages)
			.where(recipient ? eq(demoSmsMessages.recipient, recipient) : undefined)
			.orderBy(desc(demoSmsMessages.createdAt), desc(demoSmsMessages.id))
			.limit(input.limit ?? DEFAULT_LIMIT)

		return {
			messages: rows.map(row => ({ ...row, demo: true as const })),
			sender: demoSmsSenderName(environment),
		}
	}
}
