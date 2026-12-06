import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { ExpediteRequestView } from "@/features/bookings/components/expedite-request-view"
import { StaffExpediteNotice } from "@/features/bookings/components/staff-expedite-notice"
import { expediteRequestPageRoute } from "@/features/bookings/lib/expedite"
import { getAccess } from "@/features/dashboard/server/get-access"

export const metadata: Metadata = {
	title: "Expedite request",
}

/**
 * BKG-6: ask for a date with no open slots, and follow your requests.
 * RON-297: clients only. Staff who decide requests go to Expedite requests;
 * other staff are told why the page is not for them.
 */
export default async function ExpediteRequestPage() {
	const route = expediteRequestPageRoute(await getAccess())
	if (route === "queue") redirect("/expedite-requests")
	if (route === "staff") return <StaffExpediteNotice />
	return <ExpediteRequestView />
}
