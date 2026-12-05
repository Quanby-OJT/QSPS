import { eq, like } from "drizzle-orm"

import { createSmsSender } from "@repo/auth/sms"
import { demoSmsMessages } from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { bindDbBackedTests } from "@/testing/db-ready"

import { DemoSmsService } from "./demo-sms.service"

// @orpc/server is ESM-only; the service only needs its error class.
jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	},
}))

// RON-289 (TOR R066): the Demo SMS inbox.
describe("DemoSmsService", () => {
	const tests = bindDbBackedTests({
		label: "ron289",
		relations: ["demo_sms_messages"],
		database: db,
	})
	const service = new DemoSmsService()
	const DEMO = { DEMO_MODE: "true", SMS_SENDER_NAME: "BOQ" }
	// A number no real account uses: +63 9 00 then the process id.
	const mobile = `+63900${String(process.pid).padStart(7, "0").slice(-7)}`
	const other = `+63901${String(process.pid).padStart(7, "0").slice(-7)}`

	beforeAll(async () => {
		await tests.probe()
	})

	afterAll(async () => {
		if (tests.ready) {
			await db.delete(demoSmsMessages).where(like(demoSmsMessages.body, "RON-289 test%"))
		}
		if (tests.connected) await db.$client.end()
	})

	it.each([{}, { DEMO_MODE: "false" }, { DEMO_MODE: "yes" }])(
		"answers 404 when DEMO_MODE is off (%j)",
		async environment => {
			await expect(service.inbox({}, environment)).rejects.toMatchObject({ code: "NOT_FOUND" })
		}
	)

	it("refuses a recipient that is not a mobile number", async () => {
		await expect(service.inbox({ recipient: "abc" }, DEMO)).rejects.toMatchObject({
			code: "BAD_REQUEST",
		})
	})

	tests.itDb(
		"lists recorded messages newest first, labelled demo, filtered by any number format",
		async () => {
			const sender = createSmsSender(DEMO, db)
			await sender.send(mobile, "RON-289 test booking confirmed")
			await sender.send(other, "RON-289 test other number")
			await sender.send(mobile, "RON-289 test payment received")

			const inbox = await service.inbox({ recipient: `0${mobile.slice(3)}` }, DEMO)
			expect(inbox.sender).toBe("BOQ")
			expect(inbox.messages.map(message => message.body)).toEqual([
				"RON-289 test payment received",
				"RON-289 test booking confirmed",
			])
			for (const message of inbox.messages) {
				expect(message).toMatchObject({ recipient: mobile, sender: "BOQ", demo: true })
			}

			const rows = await db
				.select({ id: demoSmsMessages.id })
				.from(demoSmsMessages)
				.where(eq(demoSmsMessages.recipient, other))
			expect(rows.length).toBeGreaterThanOrEqual(1)
		}
	)
})
