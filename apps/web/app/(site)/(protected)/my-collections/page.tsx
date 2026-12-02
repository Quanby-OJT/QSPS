import type { Metadata } from "next"

import { MyCollectionsView } from "@/features/payments/components/collection-reports-view"

export const metadata: Metadata = {
	title: "My collections",
}

/** PAY-10: close the day's onsite collections and record the deposits. */
export default function MyCollectionsPage() {
	return <MyCollectionsView />
}
