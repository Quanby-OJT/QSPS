import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { ImportBatchView } from "@/features/migration/components/import-batch-view"

export const metadata: Metadata = {
	title: "Import batch",
}

/** MIG-1: one legacy import batch. */
export default async function ImportBatchPage({
	params,
}: {
	params: Promise<{ batchId: string }>
}) {
	const { batchId } = await params
	const id = Number.parseInt(batchId, 10)
	if (!Number.isInteger(id) || id <= 0) notFound()
	return <ImportBatchView batchId={id} />
}
