import { oc } from "@orpc/contract"

import { DemoSmsInboxSchema, ListDemoSmsRequestSchema } from "./demo-sms.schema.js"

/**
 * RON-289 (TOR R066, demo only): read the Demo SMS inbox. Exists only while
 * DEMO_MODE is on (404 otherwise). Needs users.roles:manage, because the inbox
 * shows every account's sign-in and verification codes.
 */
export const demoSmsContract = {
	inbox: oc
		.route({
			method: "GET",
			path: "/demo/sms",
			summary: "Read the Demo SMS inbox",
			description:
				"Messages the demo SMS adapter recorded instead of sending, newest first. 404 unless DEMO_MODE is on. Needs users.roles:manage.",
			tags: ["Demo"],
		})
		.input(ListDemoSmsRequestSchema)
		.output(DemoSmsInboxSchema),
}
