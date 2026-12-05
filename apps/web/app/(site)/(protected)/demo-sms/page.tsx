import type { Metadata } from "next"

import { DemoSmsInbox } from "@/features/demo-sms/components/demo-sms-inbox"

export const metadata: Metadata = {
	title: "Demo SMS inbox",
}

/**
 * RON-289 (TOR R066, demo only): what the system would have texted. The
 * backend answers 404 unless DEMO_MODE is on and 403 without
 * users.roles:manage; the view says which.
 */
export default function DemoSmsPage() {
	return <DemoSmsInbox />
}
