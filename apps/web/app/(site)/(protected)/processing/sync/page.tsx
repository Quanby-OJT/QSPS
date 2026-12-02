import type { Metadata } from "next"

import { SyncMonitor } from "@/features/processing/components/sync-monitor"

export const metadata: Metadata = {
	title: "Offline sync monitor",
}

export default function SyncMonitorPage() {
	return <SyncMonitor />
}
