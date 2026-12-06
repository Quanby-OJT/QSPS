import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { ProcessingQueue } from "@/features/processing/components/processing-queue"

export const metadata: Metadata = {
	title: "Processing",
}

export default async function ProcessingPage() {
	const access = await getAccess()
	const canUseOffline = canAccess(
		{ roles: access.roles, permissions: access.permissions },
		{ requiredPermission: "processing.offline:use" }
	)

	return <ProcessingQueue canUseOffline={canUseOffline} />
}
