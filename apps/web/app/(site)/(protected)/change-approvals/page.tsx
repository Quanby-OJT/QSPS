import type { Metadata } from "next"

import { ChangeApprovalsView } from "@/features/change-approvals/components/change-approvals-view"

export const metadata: Metadata = {
	title: "Change approvals",
}

/** ADM-10: major configuration changes held for Super Admin approval. */
export default function ChangeApprovalsPage() {
	return <ChangeApprovalsView />
}
