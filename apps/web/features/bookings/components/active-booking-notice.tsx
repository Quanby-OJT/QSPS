import type { Route } from "next"
import Link from "next/link"

import type { ActiveBookingError } from "@/features/bookings/api/bookings.hooks"

/**
 * RON-250 (R232): shown on the review step when the API refused the checkout
 * because the client already holds an active booking. Says why, keeps the
 * cart, and links to the booking in the way.
 */
export function ActiveBookingNotice({
	error,
}: {
	error: Pick<ActiveBookingError, "message" | "bookingId" | "referenceNumber" | "reason">
}) {
	const title =
		error.reason === "unpaid"
			? "You have a booking awaiting payment"
			: "You have an upcoming appointment"
	return (
		<div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4" role="alert">
			<p className="text-sm font-medium">{title}. Nothing was booked yet.</p>
			<p className="text-muted-foreground mt-1 text-sm">{error.message}</p>
			<Link
				href={`/transactions/${error.bookingId}` as Route}
				className="text-primary mt-2 inline-block text-sm font-medium underline-offset-4 hover:underline"
			>
				View booking {error.referenceNumber}
			</Link>
		</div>
	)
}
