import type { Metadata } from "next"

import { TurnoverView } from "@/features/migration/components/turnover-view"

export const metadata: Metadata = {
	title: "Turnover export",
}

/** MIG-6: turnover exports. */
export default function TurnoverPage() {
	return <TurnoverView />
}
