import type { Metadata } from "next"

import { StaffActivity } from "@/features/reports/components/staff-activity"

export const metadata: Metadata = { title: "Staff activity" }

export default function StaffActivityPage() {
	return <StaffActivity />
}
