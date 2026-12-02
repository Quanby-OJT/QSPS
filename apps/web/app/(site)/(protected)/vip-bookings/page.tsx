import type { Metadata } from "next"

import { VipBookingView } from "@/features/bookings/components/vip-booking-view"

export const metadata: Metadata = {
	title: "VIP booking",
}

/** BKG-7: book a designated person into any slot, regardless of capacity. */
export default function VipBookingPage() {
	return <VipBookingView />
}
