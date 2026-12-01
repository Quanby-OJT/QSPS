import type { Metadata } from "next"

import { CustomReports } from "@/features/reports/components/custom-reports"

export const metadata: Metadata = { title: "Custom reports" }

export default function CustomReportsPage() {
	return <CustomReports />
}
