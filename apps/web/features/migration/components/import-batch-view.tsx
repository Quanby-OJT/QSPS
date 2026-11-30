"use client"

import { useState } from "react"
import Link from "next/link"
import { File01Icon } from "@hugeicons/core-free-icons"
import { toast } from "sonner"

import type { ImportBatch, ImportRowStatus } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Label } from "@/core/components/ui/label"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { useIsQueryLoading } from "@/services/tanstack-query/use-query-loading"
import {
	downloadImportReport,
	useCommitImportBatchMutation,
	useImportBatchQuery,
	useImportRowsQuery,
} from "@/features/migration/api/imports.hooks"
import { NoImportAccess } from "@/features/migration/components/imports-view"
import {
	BATCH_STATUS_LABELS,
	batchStatusVariant,
	canCommit,
	commitLabel,
	ENTITY_LABELS,
	formatManilaDateTime,
	pageCount,
	rawPreview,
	ROW_STATUS_LABELS,
	ROW_STATUSES,
	rowStatusVariant,
} from "@/features/migration/lib/imports"

/** MIG-1: one batch, its reconciliation report, commit or resume, and its records. */
export function ImportBatchView({ batchId }: { batchId: number }) {
	const query = useImportBatchQuery(batchId)
	const isQueryLoading = useIsQueryLoading()
	const hydrated = useHydrated()
	const status = query.error instanceof ApiError ? query.error.status : null
	const loading = !hydrated || isQueryLoading(query)

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={File01Icon}
				title={`Import batch #${batchId}`}
				description={
					hydrated && query.data
						? `${ENTITY_LABELS[query.data.entity]} from ${query.data.fileName}`
						: "Legacy import batch"
				}
			/>
			<Link
				href="/data-import"
				className="text-primary w-fit text-sm underline-offset-4 hover:underline"
			>
				Back to all batches
			</Link>

			{status === 403 ? (
				<NoImportAccess />
			) : loading ? (
				<div className="flex flex-col gap-3" role="status" aria-label="Loading batch">
					<Skeleton className="h-48 w-full rounded-xl" />
					<Skeleton className="h-64 w-full rounded-xl" />
				</div>
			) : status === 404 ? (
				<p className="text-muted-foreground text-sm">This batch was not found.</p>
			) : query.isError ? (
				<div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4">
					<p className="text-sm font-medium">Could not load the batch.</p>
					<p className="text-muted-foreground mt-1 text-sm">{query.error.message}</p>
					<Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>
						Retry
					</Button>
				</div>
			) : query.data ? (
				<>
					<SummaryCard batch={query.data} />
					<RowsCard batch={query.data} />
				</>
			) : null}
		</section>
	)
}

function SummaryCard({ batch }: { batch: ImportBatch }) {
	const commit = useCommitImportBatchMutation()
	const [downloading, setDownloading] = useState(false)

	async function runCommit() {
		try {
			await commit.mutateAsync(batch.id)
			toast.success(batch.status === "failed" ? "Import resumed" : "Import started")
		} catch (caught) {
			toast.error(caught instanceof Error ? caught.message : "Could not start the import")
		}
	}

	async function download() {
		setDownloading(true)
		try {
			await downloadImportReport(batch.id)
		} catch (caught) {
			toast.error(caught instanceof Error ? caught.message : "Could not download the report")
		} finally {
			setDownloading(false)
		}
	}

	const stats: [string, number][] = [
		["Source records", batch.sourceCount],
		["Valid, not yet written", batch.validCount],
		["Invalid", batch.invalidCount],
		["Duplicate", batch.duplicateCount],
		["Needs review", batch.reviewCount],
		["Imported", batch.importedCount],
		["Skipped, already imported", batch.skippedCount],
	]

	return (
		<section className="bg-card rounded-xl border p-4" aria-labelledby="batch-summary">
			<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
			<div className="flex flex-wrap items-center gap-2">
				<h2 id="batch-summary" className="text-lg font-bold tracking-tight">
					Reconciliation
				</h2>
				<Badge variant={batchStatusVariant(batch.status)}>
					{BATCH_STATUS_LABELS[batch.status]}
				</Badge>
				{batch.status === "committing" ? (
					<span className="text-muted-foreground text-sm" role="status">
						Importing. This page updates by itself.
					</span>
				) : null}
			</div>

			<dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
				{stats.map(([label, value]) => (
					<div key={label} className="rounded-lg border p-3">
						<dt className="text-muted-foreground text-xs">{label}</dt>
						<dd className="text-xl font-semibold">{value.toLocaleString("en-PH")}</dd>
					</div>
				))}
			</dl>

			<dl className="mt-4 grid gap-3 text-sm">
				<div>
					<dt className="text-muted-foreground text-xs">Source checksum (sha256)</dt>
					<dd className="font-mono text-xs break-all">{batch.sourceChecksum}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground text-xs">Imported checksum (sha256)</dt>
					<dd className="font-mono text-xs break-all">
						{batch.importedChecksum ?? "Not committed yet"}
					</dd>
				</div>
				<div>
					<dt className="text-muted-foreground text-xs">Uploaded</dt>
					<dd>
						{formatManilaDateTime(batch.createdAt)} by {batch.createdByEmail ?? "unknown"}
					</dd>
				</div>
				{batch.committedAt ? (
					<div>
						<dt className="text-muted-foreground text-xs">Committed</dt>
						<dd>{formatManilaDateTime(batch.committedAt)}</dd>
					</div>
				) : null}
			</dl>

			{batch.error ? (
				<div
					className="border-destructive/30 bg-destructive/5 mt-4 rounded-lg border p-3 text-sm"
					role="alert"
				>
					<p className="font-medium">The import stopped</p>
					<p className="text-muted-foreground mt-1">{batch.error}</p>
				</div>
			) : null}

			{batch.reviewCount > 0 ? (
				<div className="border-gold/50 bg-gold/10 mt-4 rounded-lg border p-3 text-sm" role="status">
					<p className="font-medium">
						{batch.reviewCount} record{batch.reviewCount === 1 ? " needs" : "s need"} a manual
						decision
					</p>
					<p className="text-muted-foreground mt-1">
						They share an email or mobile number with another record or with an existing QSPS
						account, so they are neither imported nor merged. Choose Needs review under Records to
						see why. Correct the legacy data and upload a new file, or leave them out.
					</p>
				</div>
			) : null}

			{batch.entity === "users" ? (
				<p className="text-muted-foreground mt-4 text-sm">
					Imported clients have no password. They claim their account with Claim my account on the
					sign-in page, or by trying to sign in, and set a new password from the emailed link.
				</p>
			) : null}

			<div className="mt-4 flex flex-wrap gap-2">
				{canCommit(batch) ? (
					<Button onClick={() => void runCommit()} disabled={commit.isPending}>
						{commit.isPending ? "Starting..." : commitLabel(batch)}
					</Button>
				) : null}
				<Button variant="outline" onClick={() => void download()} disabled={downloading}>
					{downloading ? "Preparing..." : "Download reconciliation (CSV)"}
				</Button>
			</div>
			{canCommit(batch) ? (
				<p className="text-muted-foreground mt-2 text-xs">
					Committing writes the valid records to the live tables. Records already imported are
					skipped, so running it again never duplicates anything.
				</p>
			) : null}
		</section>
	)
}

function RowsCard({ batch }: { batch: ImportBatch }) {
	const [status, setStatus] = useState<ImportRowStatus | "all">("all")
	const [page, setPage] = useState(1)
	const query = useImportRowsQuery(
		batch.id,
		status === "all" ? undefined : status,
		page,
		batch.status === "committing"
	)
	const data = query.data
	const pages = data ? pageCount(data.total, data.pageSize) : 1

	return (
		<section className="bg-card rounded-xl border p-4" aria-labelledby="batch-rows">
			<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
			<div className="flex flex-wrap items-end justify-between gap-3">
				<h2 id="batch-rows" className="text-lg font-bold tracking-tight">
					Records
				</h2>
				<div className="flex items-center gap-2">
					<Label htmlFor="row-status" className="text-sm">
						Show
					</Label>
					<select
						id="row-status"
						value={status}
						onChange={event => {
							setStatus(event.target.value as ImportRowStatus | "all")
							setPage(1)
						}}
						className="border-input bg-background h-9 rounded-md border px-3 text-sm"
					>
						<option value="all">All records</option>
						{ROW_STATUSES.map(value => (
							<option key={value} value={value}>
								{ROW_STATUS_LABELS[value]}
							</option>
						))}
					</select>
				</div>
			</div>

			{query.isLoading ? (
				<Skeleton className="mt-4 h-40 w-full" />
			) : query.isError ? (
				<p className="text-destructive mt-4 text-sm">{query.error.message}</p>
			) : !data || data.rows.length === 0 ? (
				<p className="text-muted-foreground mt-4 text-sm">No records with this status.</p>
			) : (
				<div className="mt-4 overflow-x-auto">
					<table className="w-full text-left text-sm">
						<thead>
							<tr className="text-muted-foreground text-xs">
								<th className="py-2 pr-3 font-medium">Row</th>
								<th className="py-2 pr-3 font-medium">legacy_id</th>
								<th className="py-2 pr-3 font-medium">Status</th>
								<th className="py-2 pr-3 font-medium">Detail</th>
								<th className="py-2 font-medium">Record</th>
							</tr>
						</thead>
						<tbody>
							{data.rows.map(row => (
								<tr key={row.id} className="border-t align-top">
									<td className="py-2 pr-3">{row.rowNumber}</td>
									<td className="py-2 pr-3 font-mono text-xs">{row.legacyId ?? "-"}</td>
									<td className="py-2 pr-3">
										<Badge variant={rowStatusVariant(row.status)}>
											{ROW_STATUS_LABELS[row.status]}
										</Badge>
									</td>
									<td className="py-2 pr-3">
										{row.error ?? (row.targetId ? `Record #${row.targetId}` : "-")}
									</td>
									<td className="text-muted-foreground max-w-md py-2 font-mono text-xs break-all">
										{rawPreview(row.raw)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			{data && data.total > data.pageSize ? (
				<div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
					<Button
						size="sm"
						variant="outline"
						disabled={page <= 1}
						onClick={() => setPage(page - 1)}
					>
						Previous
					</Button>
					<span>
						Page {page} of {pages} ({data.total} records)
					</span>
					<Button
						size="sm"
						variant="outline"
						disabled={page >= pages}
						onClick={() => setPage(page + 1)}
					>
						Next
					</Button>
				</div>
			) : null}
		</section>
	)
}
