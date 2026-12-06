import type { Metadata } from "next"

import { WalkInView } from "@/features/bookings/components/walk-in-view"
import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"

export const metadata: Metadata = {
	title: "Walk-in",
}

/** PRC-2 & OFF-1: encode a walk-in client and book them into today's schedule. */
export default async function WalkInPage() {
	const access = await getAccess()
	const canUseOffline = canAccess(
		{ roles: access.roles, permissions: access.permissions },
		{ requiredPermission: "processing.offline:use" }
	)

	return <WalkInView canUseOffline={canUseOffline} />
}
