import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { RefundRequestsView } from "@/features/payments/components/refund-requests-view"

export const metadata: Metadata = {
	title: "Refunds",
}

/** PAY-7: file, approve and settle refund and forfeiture requests. */
export default async function RefundsPage() {
	const access = await getAccess()
	return (
		<RefundRequestsView
			canRequest={canAccess(access, { requiredPermission: "payments.refunds:request" })}
			canApprove={canAccess(access, { requiredPermission: "payments.refunds:approve" })}
		/>
	)
}
