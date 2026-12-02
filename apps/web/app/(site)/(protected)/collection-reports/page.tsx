import type { Metadata } from "next"

import { CollectionReportsView } from "@/features/payments/components/collection-reports-view"

export const metadata: Metadata = {
	title: "Collection reports",
}

/** PAY-10: supervisors review and verify the daily Reports of Collections and Deposits. */
export default function CollectionReportsPage() {
	return <CollectionReportsView />
}
