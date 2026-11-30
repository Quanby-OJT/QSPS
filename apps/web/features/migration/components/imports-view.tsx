"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { File01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
	IMPORT_ENTITIES,
	IMPORT_MAX_ROWS,
	type ImportBatch,
	type ImportEntity,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/core/components/ui/empty"
import { Label } from "@/core/components/ui/label"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { useIsQueryLoading } from "@/services/tanstack-query/use-query-loading"
import {
	useCreateImportBatchMutation,
	useImportBatchesQuery,
} from "@/features/migration/api/imports.hooks"
import {
	BATCH_STATUS_LABELS,
	batchStatusVariant,
	ENTITY_LABELS,
	formatManilaDateTime,
} from "@/features/migration/lib/imports"

/**
 * MIG-1: legacy import (Flow F). Upload a staging file to run a dry-run, then
 * open the batch to read its report and commit it.
 */
export function ImportsView() {
	const query = useImportBatchesQuery()
	const isQueryLoading = useIsQueryLoading()
	const hydrated = useHydrated()
	const forbidden = query.error instanceof ApiError && query.error.status === 403
	const loading = !hydrated || isQueryLoading(query)

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={File01Icon}
				title="Data import"
				description="Load legacy data from a staging file. A dry-run checks every record first; nothing reaches the live tables until you commit."
			/>

			{forbidden ? (
				<NoImportAccess />
			) : (
				<>
					<UploadCard />
					<section className="bg-card rounded-xl border p-4" aria-labelledby="import-batches">
						<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
						<h2 id="import-batches" className="text-lg font-bold tracking-tight">
							Batches
						</h2>
						{loading ? (
							<div className="mt-3 flex flex-col gap-2" role="status" aria-label="Loading batches">
								<Skeleton className="h-10 w-full" />
								<Skeleton className="h-10 w-full" />
							</div>
						) : query.isError ? (
							<div className="mt-3">
								<p className="text-destructive text-sm">{query.error.message}</p>
								<Button className="mt-2" variant="outline" onClick={() => void query.refetch()}>
									Retry
								</Button>
							</div>
						) : !query.data || query.data.length === 0 ? (
							<p className="text-muted-foreground mt-3 text-sm">No batches yet.</p>
						) : (
							<BatchesTable batches={query.data} />
						)}
					</section>
				</>
			)}
		</section>
	)
}

export function NoImportAccess() {
	return (
		<Empty className="border">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<HugeiconsIcon icon={File01Icon} strokeWidth={2} />
				</EmptyMedia>
				<EmptyTitle>You do not have access to data import</EmptyTitle>
				<EmptyDescription>
					Data import needs the migration.imports:manage permission. Ask an administrator if you
					need it. This attempt has been recorded.
				</EmptyDescription>
			</EmptyHeader>
		</Empty>
	)
}

function UploadCard() {
	const router = useRouter()
	const create = useCreateImportBatchMutation()
	const [entity, setEntity] = useState<ImportEntity>("locations")
	const [file, setFile] = useState<File | null>(null)
	const [error, setError] = useState<string | null>(null)

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (!file) {
			setError("Choose a .csv or .jsonl file")
			return
		}
		setError(null)
		try {
			const batch = await create.mutateAsync({ entity, file })
			toast.success(
				`Batch #${batch.id} checked: ${batch.validCount} valid, ${batch.invalidCount} invalid, ${batch.duplicateCount} duplicate, ${batch.reviewCount} need review`
			)
			router.push(`/data-import/${batch.id}`)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Could not upload the file")
		}
	}

	return (
		<section className="bg-card rounded-xl border p-4" aria-labelledby="import-upload">
			<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
			<h2 id="import-upload" className="text-lg font-bold tracking-tight">
				Upload a staging file
			</h2>
			<p className="text-muted-foreground mt-1 text-sm">
				CSV or JSON Lines, up to 5 MB and {IMPORT_MAX_ROWS.toLocaleString("en-PH")} records. The
				column layouts are in docs/migration in the repository.
			</p>
			<form
				noValidate
				onSubmit={event => void submit(event)}
				className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end"
			>
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="import-entity">What the file holds</Label>
					<select
						id="import-entity"
						value={entity}
						onChange={event => setEntity(event.target.value as ImportEntity)}
						className="border-input bg-background h-9 rounded-md border px-3 text-sm"
					>
						{IMPORT_ENTITIES.map(value => (
							<option key={value} value={value}>
								{ENTITY_LABELS[value]}
							</option>
						))}
					</select>
				</div>
				<div className="flex flex-1 flex-col gap-1.5">
					<Label htmlFor="import-file">File</Label>
					<input
						id="import-file"
						type="file"
						accept=".csv,.jsonl,.ndjson"
						onChange={event => {
							setFile(event.target.files?.[0] ?? null)
							setError(null)
						}}
						aria-describedby="import-file-message"
						className="text-sm file:mr-3 file:rounded-md file:border file:bg-transparent file:px-3 file:py-1.5 file:text-sm"
					/>
				</div>
				<Button type="submit" disabled={create.isPending}>
					{create.isPending ? "Checking..." : "Run dry-run"}
				</Button>
			</form>
			{error ? (
				<p id="import-file-message" role="alert" className="text-destructive mt-2 text-sm">
					{error}
				</p>
			) : (
				<p id="import-file-message" className="text-muted-foreground mt-2 text-xs">
					The dry-run stores and checks every record. Nothing is written to the live tables.
				</p>
			)}
		</section>
	)
}

function BatchesTable({ batches }: { batches: ImportBatch[] }) {
	return (
		<div className="mt-3 overflow-x-auto">
			<table className="w-full text-left text-sm">
				<thead>
					<tr className="text-muted-foreground text-xs">
						<th className="py-2 pr-3 font-medium">Batch</th>
						<th className="py-2 pr-3 font-medium">Holds</th>
						<th className="py-2 pr-3 font-medium">File</th>
						<th className="py-2 pr-3 font-medium">Status</th>
						<th className="py-2 pr-3 font-medium">Records</th>
						<th className="py-2 pr-3 font-medium">Valid / invalid / duplicate / review</th>
						<th className="py-2 pr-3 font-medium">Imported / skipped</th>
						<th className="py-2 font-medium">Uploaded</th>
					</tr>
				</thead>
				<tbody>
					{batches.map(batch => (
						<tr key={batch.id} className="border-t align-top">
							<td className="py-2 pr-3">
								<Link
									href={`/data-import/${batch.id}`}
									className="text-primary font-medium underline-offset-4 hover:underline"
								>
									#{batch.id}
								</Link>
							</td>
							<td className="py-2 pr-3">{ENTITY_LABELS[batch.entity]}</td>
							<td className="max-w-48 truncate py-2 pr-3" title={batch.fileName}>
								{batch.fileName}
							</td>
							<td className="py-2 pr-3">
								<Badge variant={batchStatusVariant(batch.status)}>
									{BATCH_STATUS_LABELS[batch.status]}
								</Badge>
							</td>
							<td className="py-2 pr-3">{batch.sourceCount}</td>
							<td className="py-2 pr-3">
								{batch.validCount} / {batch.invalidCount} / {batch.duplicateCount} /{" "}
								{batch.reviewCount}
							</td>
							<td className="py-2 pr-3">
								{batch.importedCount} / {batch.skippedCount}
							</td>
							<td className="py-2">
								{formatManilaDateTime(batch.createdAt)}
								<br />
								<span className="text-muted-foreground text-xs">
									{batch.createdByEmail ?? "Unknown"}
								</span>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}
