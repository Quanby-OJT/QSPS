import { z } from "zod"

/**
 * RON-289 (TOR R066, demo only): the Demo SMS inbox. While DEMO_MODE is on,
 * every SMS the system would send (mobile verification and sign-in codes,
 * booking and payment notices) is recorded here instead of reaching a phone.
 * With DEMO_MODE off the routes answer 404.
 */

/** Most messages one inbox read returns. */
export const MAX_DEMO_SMS_MESSAGES = 200

/** Label every client shows on these messages: they never left the system. */
export const DEMO_SMS_LABEL = "Demo"

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

export const ListDemoSmsRequestSchema = z.object({
	/** Only messages to this number (09…, 63… or +63… forms accepted). */
	recipient: z.string().trim().min(1).max(32).optional(),
	limit: z.coerce.number().int().min(1).max(MAX_DEMO_SMS_MESSAGES).optional(),
})

export const DemoSmsMessageSchema = z.object({
	id: z.number().int(),
	/** E.164 destination. */
	recipient: z.string(),
	/** The SMS_SENDER_NAME mask the phone would show. */
	sender: z.string(),
	body: z.string(),
	createdAt: dateField,
	/** Always true: recorded by the demo adapter, never sent. */
	demo: z.literal(true),
})

export const DemoSmsInboxSchema = z.object({
	messages: z.array(DemoSmsMessageSchema),
	/** The mask the demo adapter is using now. */
	sender: z.string(),
})

export type ListDemoSmsRequest = z.infer<typeof ListDemoSmsRequestSchema>
export type DemoSmsMessage = z.infer<typeof DemoSmsMessageSchema>
export type DemoSmsInbox = z.infer<typeof DemoSmsInboxSchema>
