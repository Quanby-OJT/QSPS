import type { Metadata } from "next"

import { BookingWizard } from "@/features/bookings/components/booking-wizard"
import { bookingWizardStart } from "@/features/bookings/lib/expedite"

export const metadata: Metadata = {
	title: "Book an appointment",
}

/** RON-297: `?serviceId=&locationId=&date=` opens the wizard on that date (from Expedite request). */
export default async function BookPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
	const start = bookingWizardStart(await searchParams)
	return (
		<BookingWizard
			key={start ? `${start.serviceId}:${start.locationId}:${start.date}` : "new"}
			start={start ?? undefined}
		/>
	)
}
