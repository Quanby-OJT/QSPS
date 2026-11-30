import type { Metadata } from "next"

import { ImportsView } from "@/features/migration/components/imports-view"

export const metadata: Metadata = {
	title: "Data import",
}

/** MIG-1: legacy import batches. */
export default function DataImportPage() {
	return <ImportsView />
}
