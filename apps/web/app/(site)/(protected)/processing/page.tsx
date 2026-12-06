import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { ProcessingQueue } from "@/features/processing/components/processing-queue"

export const metadata: Metadata = {
	title: "Processing",
}

export default async function ProcessingPage() {
	const access = await getAccess()
	const holder = { roles: access.roles, permissions: access.permissions }
	const canUseOffline = canAccess(holder, { requiredPermission: "processing.offline:use" })
	// The Request for Payment offered when check-in is refused as unpaid.
	const canPrint = canAccess(holder, { requiredPermission: "certificates.documents:print" })

	return <ProcessingQueue canUseOffline={canUseOffline} canPrint={canPrint} />
}
