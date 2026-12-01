import type { Metadata } from "next"

import { ExpediteQueueView } from "@/features/bookings/components/expedite-queue-view"

export const metadata: Metadata = {
	title: "Expedite requests",
}

/** BKG-6: approve or reject expedite requests inside your Scope. */
export default function ExpediteRequestsPage() {
	return <ExpediteQueueView />
}
