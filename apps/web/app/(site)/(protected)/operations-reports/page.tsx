import type { Metadata } from "next"

import { OperationsReports } from "@/features/reports/components/operations-reports"

export const metadata: Metadata = {
	title: "Operations reports",
}

export default function OperationsReportsPage() {
	return <OperationsReports />
}
