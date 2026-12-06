import type { Metadata } from "next"

import { StaffBookingView } from "@/features/bookings/components/staff-booking-view"
import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"

export const metadata: Metadata = {
	title: "Manage bookings",
}

/**
 * BKG-8: find a booking, reschedule a service, or apply an override. The
 * buttons follow the caller's keys; the API checks them again with the Scope.
 */
export default async function ManageBookingsPage() {
	const access = await getAccess()
	const profile = { roles: access.roles, permissions: access.permissions }
	// The processing item page needs processing.queue:read (the API also checks the Scope).
	const canOpenProcessing = canAccess(profile, { requiredPermission: "processing.queue:read" })

	return (
		<StaffBookingView
			canReschedule={canAccess(profile, { requiredPermission: "bookings.all:reschedule" })}
			canOverride={canAccess(profile, { requiredPermission: "bookings.all:override" })}
			canOpenProcessing={canOpenProcessing}
		/>
	)
}
