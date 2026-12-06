"use client"

import { useState } from "react"
import { File01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { TURNOVER_LINK_DAYS, type TurnoverExport } from "@repo/contracts"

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
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { useIsQueryLoading } from "@/services/tanstack-query/use-query-loading"
import {
	downloadTurnoverExport,
	useRequestTurnoverMutation,
	useTurnoverExportsQuery,
} from "@/features/migration/api/turnover.hooks"
import { formatManilaDateTime } from "@/features/migration/lib/imports"
import {
	componentStatusVariant,
	formatBytes,
	incompleteComponents,
	isBuilding,
	totalFiles,
	totalRows,
	TURNOVER_COMPONENT_LABELS,
	TURNOVER_COMPONENT_STATUS_LABELS,
	TURNOVER_STATUS_LABELS,
	turnoverStatusVariant,
} from "@/features/migration/lib/turnover"

/**
 * MIG-6: build the turnover archive BOQ needs to take over (TOR X, XVII,
 * XXII.12), encrypted with BOQ's key, and download it.
 */
export function TurnoverView() {
	const query = useTurnoverExportsQuery()
	const request = useRequestTurnoverMutation()
	const isQueryLoading = useIsQueryLoading()
	const hydrated = useHydrated()
	const forbidden = query.error instanceof ApiError && query.error.status === 403
	const loading = !hydrated || isQueryLoading(query)
	const building = query.data ? isBuilding(query.data.exports) : false

	async function requestExport() {
		try {
			const created = await request.mutateAsync()
			toast.success(`Export #${created.id} started. This page updates by itself.`)
		} catch (caught) {
			toast.error(caught instanceof Error ? caught.message : "Could not start the export")
		}
	}

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={File01Icon}
				title="Turnover export"
				description="Everything a successor needs to take over QSPS, in one archive encrypted with BOQ's key."
			/>

			{forbidden ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={File01Icon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>You do not have access to turnover exports</EmptyTitle>
						<EmptyDescription>
							Turnover exports need the migration.exports:create permission, held by Super Admin.
							This attempt has been recorded.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : loading ? (
				<div className="flex flex-col gap-3" role="status" aria-label="Loading turnover exports">
					<Skeleton className="h-40 w-full rounded-xl" />
					<Skeleton className="h-40 w-full rounded-xl" />
				</div>
			) : query.isError ? (
				<div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4">
					<p className="text-sm font-medium">Could not load turnover exports.</p>
					<p className="text-muted-foreground mt-1 text-sm">{query.error.message}</p>
					<Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>
						Retry
					</Button>
				</div>
			) : query.data ? (
				<>
					<section className="bg-card rounded-xl border p-4" aria-labelledby="turnover-request">
						<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
						<h2 id="turnover-request" className="text-lg font-bold tracking-tight">
							Build a turnover archive
						</h2>
						<p className="text-muted-foreground mt-1 text-sm">
							The archive holds a full database dump, every table as CSV, Locations and Services in
							the legacy import layout, the API specification, the migration history, the
							configuration and env templates with secrets removed, every stored file (uploads,
							announcement media, deposit slips, archive files), the source code with its git
							history, the system documentation, and a manifest with checksums. Only you can
							download it, for {TURNOVER_LINK_DAYS} days.
						</p>
						{!query.data.keyConfigured ? (
							<div
								className="border-destructive/30 bg-destructive/5 mt-3 rounded-lg border p-3 text-sm"
								role="alert"
							>
								<p className="font-medium">BOQ&apos;s encryption key is not set</p>
								<p className="text-muted-foreground mt-1">
									Set TURNOVER_EXPORT_KEY on the server to the key BOQ supplies before building an
									archive.
								</p>
							</div>
						) : null}
						<Button
							className="mt-4"
							onClick={() => void requestExport()}
							disabled={!query.data.keyConfigured || building || request.isPending}
						>
							{request.isPending
								? "Starting..."
								: building
									? "An export is being built"
									: "Build turnover archive"}
						</Button>
					</section>

					<section className="bg-card rounded-xl border p-4" aria-labelledby="turnover-exports">
						<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
						<h2 id="turnover-exports" className="text-lg font-bold tracking-tight">
							Exports
						</h2>
						{query.data.exports.length === 0 ? (
							<p className="text-muted-foreground mt-3 text-sm">No exports yet.</p>
						) : (
							<ul className="mt-3 flex flex-col">
								{query.data.exports.map(item => (
									<ExportRow key={item.id} item={item} />
								))}
							</ul>
						)}
					</section>
				</>
			) : null}
		</section>
	)
}

function ExportRow({ item }: { item: TurnoverExport }) {
	const [downloading, setDownloading] = useState(false)

	async function download() {
		setDownloading(true)
		try {
			await downloadTurnoverExport(item.id)
		} catch (caught) {
			toast.error(caught instanceof Error ? caught.message : "Could not download the archive")
		} finally {
			setDownloading(false)
		}
	}

	return (
		<li className="flex flex-col gap-2 border-t py-3 first:border-t-0">
			<div className="flex flex-wrap items-center gap-2">
				<span className="font-semibold">Export #{item.id}</span>
				<Badge variant={turnoverStatusVariant(item.status)}>
					{TURNOVER_STATUS_LABELS[item.status]}
				</Badge>
				<span className="text-muted-foreground text-sm">
					{formatManilaDateTime(item.createdAt)} by {item.requestedByEmail ?? "unknown"}
				</span>
				{item.canDownload ? (
					<Button
						size="sm"
						className="ml-auto"
						onClick={() => void download()}
						disabled={downloading}
					>
						{downloading ? "Downloading..." : "Download"}
					</Button>
				) : null}
			</div>

			{item.status === "ready" || item.status === "expired" ? (
				<p className="text-muted-foreground text-sm">
					{formatBytes(item.sizeBytes)}
					{item.manifest
						? `, ${totalFiles(item.manifest).toLocaleString("en-PH")} files, ${item.manifest.tables.length} tables, ${totalRows(item.manifest).toLocaleString("en-PH")} rows`
						: null}
					{item.expiresAt
						? item.status === "ready"
							? `. Available until ${formatManilaDateTime(item.expiresAt)}`
							: `. Expired ${formatManilaDateTime(item.expiresAt)}`
						: null}
					{`. Downloaded ${item.downloadCount} time${item.downloadCount === 1 ? "" : "s"}.`}
				</p>
			) : null}

			{item.error ? (
				<p className="text-destructive text-sm" role="alert">
					{item.error}
				</p>
			) : null}

			{item.manifest && incompleteComponents(item.manifest).length > 0 ? (
				<div
					className="border-destructive/30 bg-destructive/5 rounded-lg border p-3 text-sm"
					role="alert"
				>
					<p className="font-medium">This archive is not a complete turnover</p>
					<ul className="text-muted-foreground mt-1 flex flex-col gap-1">
						{incompleteComponents(item.manifest).map(part => (
							<li key={part.name}>
								<span className="text-foreground font-medium">
									{TURNOVER_COMPONENT_LABELS[part.name]}:{" "}
									{TURNOVER_COMPONENT_STATUS_LABELS[part.status].toLowerCase()}.
								</span>{" "}
								{part.note}
							</li>
						))}
					</ul>
				</div>
			) : null}

			{item.manifest ? (
				<details className="text-sm">
					<summary className="text-primary cursor-pointer">Archive contents</summary>
					<p className="text-muted-foreground mt-2 text-xs">
						Checksum of the encrypted file (sha256)
					</p>
					<p className="font-mono text-xs break-all">{item.checksum}</p>
					{item.manifest.components ? (
						<div className="mt-2 overflow-x-auto">
							<table className="text-left text-xs">
								<thead>
									<tr className="text-muted-foreground">
										<th className="py-1 pr-4 font-medium">Part</th>
										<th className="py-1 pr-4 font-medium">Status</th>
										<th className="py-1 pr-4 font-medium">Files</th>
										<th className="py-1 font-medium">Size</th>
									</tr>
								</thead>
								<tbody>
									{item.manifest.components.map(part => (
										<tr key={part.name} className="border-t">
											<td className="py-1 pr-4">{TURNOVER_COMPONENT_LABELS[part.name]}</td>
											<td className="py-1 pr-4">
												<Badge variant={componentStatusVariant(part.status)}>
													{TURNOVER_COMPONENT_STATUS_LABELS[part.status]}
												</Badge>
											</td>
											<td className="py-1 pr-4">{part.fileCount.toLocaleString("en-PH")}</td>
											<td className="py-1">{formatBytes(part.sizeBytes)}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : null}
					<div className="mt-2 overflow-x-auto">
						<table className="text-left text-xs">
							<thead>
								<tr className="text-muted-foreground">
									<th className="py-1 pr-4 font-medium">Table</th>
									<th className="py-1 font-medium">Rows</th>
								</tr>
							</thead>
							<tbody>
								{item.manifest.tables.map(table => (
									<tr key={table.name} className="border-t">
										<td className="py-1 pr-4 font-mono">{table.name}</td>
										<td className="py-1">{table.rows.toLocaleString("en-PH")}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</details>
			) : null}
		</li>
	)
}
