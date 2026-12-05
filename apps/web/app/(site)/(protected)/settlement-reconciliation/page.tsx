import type { Metadata } from "next"

import { SettlementReconciliationView } from "@/features/payments/components/settlement-reconciliation-view"

export const metadata: Metadata = {
	title: "Settlement reconciliation",
}

/** RON-287 (PAY-8): provider settlement files matched against QSPS payments. */
export default function SettlementReconciliationPage() {
	return <SettlementReconciliationView />
}
