import type { Metadata } from "next"

import { ExpediteRequestView } from "@/features/bookings/components/expedite-request-view"

export const metadata: Metadata = {
	title: "Expedite request",
}

/** BKG-6: ask for a date with no open slots, and follow your requests. */
export default function ExpediteRequestPage() {
	return <ExpediteRequestView />
}
