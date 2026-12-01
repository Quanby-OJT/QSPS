import type { Metadata } from "next"

import { SalesReport } from "@/features/reports/components/sales-report"

export const metadata: Metadata = { title: "Sales and collections" }

export default function SalesReportsPage() {
	return <SalesReport />
}
