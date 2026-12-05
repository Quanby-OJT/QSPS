"use client"

import { useState, type FormEvent } from "react"
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { toast } from "sonner"

import {
	SETTLEMENT_RESOLUTIONS,
	type DemoSettlementFile,
	type SettlementLine,
	type SettlementLineStatus,
	type SettlementResolution,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { useDemoModeQuery } from "@/features/demo/api/demo-mode.hooks"
import { DemoMarker } from "@/features/demo/components/demo-banner"
import {
	useGenerateDemoSettlementMutation,
	useImportSettlementMutation,
	useReconciliationReportQuery,
	useResolveSettlementLineMutation,
	useSettlementBatchesQuery,
	useSettlementBatchQuery,
} from "@/features/payments/api/settlement.hooks"
import { feeInPesos } from "@/features/services/lib/fee"

const field = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
const DEMO_PROVIDERS = ["demo-gcash", "demo-maya", "demo-card", "demo-linkbiz"] as const

const STATUS_LABELS: Record<SettlementLineStatus, string> = {
	matched: "Matched",
	amount_mismatch: "Amount differs",
	unknown_reference: "Not in QSPS",
	missing_in_file: "Missing from file",
	duplicate: "Listed twice",
}

const RESOLUTION_LABELS: Record<SettlementResolution, string> = {
	accepted: "Accepted as settled",
	provider_corrected: "Corrected by the provider",
	written_off: "Written off",
}

function pesos(centavos: number | null): string {
	if (centavos === null) return "—"
	return `₱${Number(feeInPesos(centavos)).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

/** Today in Asia/Manila as YYYY-MM-DD. */
function manilaDay(offsetDays = 0): string {
	const date = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000)
	return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(date)
}

function errorText(error: unknown, action: string): string {
	if (error instanceof ApiError && error.status === 403) {
		return `${action} needs the payments.deposits:verify permission. This attempt has been recorded.`
	}
	return error instanceof Error ? error.message : `${action} failed`
}

/**
 * RON-287 (PAY-8, TOR R014): settlement files from the payment providers,
 * matched against QSPS payments. Auditors read; payment administrators
 * import files and resolve mismatches. In demo mode a settlement file can be
 * generated from the demo payments, with deliberate mismatches.
 */
export function SettlementReconciliationView() {
	const hydrated = useHydrated()
	const demo = useDemoModeQuery()

	return (
		<section className="flex w-full flex-col gap-8">
			<PageHeader
				icon={CheckmarkCircle02Icon}
				title="Settlement reconciliation"
				description="Compare what QSPS recorded as received with what each payment provider says it settled. Import a provider's settlement file, review every line that does not match, and record how it was resolved. Imports and resolutions are recorded in the audit log."
			/>
			{hydrated ? (
				<>
					<ReportSection />
					<ImportSection demoMode={demo.data?.demoMode === true} />
					<BatchesSection />
				</>
			) : (
				<p className="text-muted-foreground text-sm" role="status">
					Loading…
				</p>
			)}
		</section>
	)
}

function ReportSection() {
	const [range, setRange] = useState(() => ({ dateFrom: manilaDay(-6), dateTo: manilaDay() }))
	const report = useReconciliationReportQuery(range)
	const forbidden = report.error instanceof ApiError && report.error.status === 403

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		setRange({ dateFrom: String(data.get("dateFrom")), dateTo: String(data.get("dateTo")) })
	}

	return (
		<section className="flex flex-col gap-3" aria-labelledby="reconciliation-report-heading">
			<h2 id="reconciliation-report-heading" className="text-lg font-semibold">
				Expected against settled, per day and channel
			</h2>
			<form onSubmit={submit} className="flex flex-wrap items-end gap-3">
				<div className="flex flex-col gap-1">
					<Label htmlFor="report-from">From</Label>
					<Input
						id="report-from"
						name="dateFrom"
						type="date"
						defaultValue={range.dateFrom}
						required
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label htmlFor="report-to">To</Label>
					<Input id="report-to" name="dateTo" type="date" defaultValue={range.dateTo} required />
				</div>
				<Button type="submit" variant="outline">
					Show
				</Button>
			</form>
			{forbidden ? (
				<p role="alert" className="text-sm">
					Viewing reconciliation needs the payments.reconciliation:read permission. This attempt has
					been recorded.
				</p>
			) : report.isError ? (
				<p role="alert" className="text-sm">
					{report.error.message}
				</p>
			) : report.isPending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading the report…
				</p>
			) : report.data.rows.length === 0 ? (
				<p className="bg-card rounded-xl border p-6 text-sm">
					No online payments and no settlement files in this range.
				</p>
			) : (
				<div className="overflow-x-auto rounded-xl border">
					<table className="w-full text-sm">
						<thead className="bg-muted/50 text-left">
							<tr>
								<th className="p-2">Day</th>
								<th className="p-2">Channel</th>
								<th className="p-2 text-right">Expected</th>
								<th className="p-2 text-right">Settled</th>
								<th className="p-2 text-right">Difference</th>
								<th className="p-2">Mismatches</th>
							</tr>
						</thead>
						<tbody>
							{report.data.rows.map(row => (
								<tr key={`${row.date}-${row.providerCode}-${row.channelCode}`} className="border-t">
									<td className="p-2 font-mono">{row.date}</td>
									<td className="p-2">
										{row.channelCode}{" "}
										<span className="text-muted-foreground">({row.providerCode})</span>
										{row.isSimulated ? <DemoMarker className="ml-2" /> : null}
									</td>
									<td className="p-2 text-right">
										{pesos(row.expectedTotalCentavos)}
										<span className="text-muted-foreground block text-xs">
											{row.expectedCount} payments
										</span>
									</td>
									<td className="p-2 text-right">
										{row.settledTotalCentavos === null ? (
											<span className="text-muted-foreground">No file yet</span>
										) : (
											<>
												{pesos(row.settledTotalCentavos)}
												<span className="text-muted-foreground block text-xs">
													{row.settledCount} lines
												</span>
											</>
										)}
									</td>
									<td
										className={`p-2 text-right ${row.differenceCentavos ? "text-destructive font-semibold" : ""}`}
									>
										{pesos(row.differenceCentavos)}
									</td>
									<td className="p-2">
										{row.mismatchCount === 0 ? (
											row.settledTotalCentavos === null ? null : (
												<Badge variant="secondary">All matched</Badge>
											)
										) : (
											<Badge variant={row.openCount ? "destructive" : "secondary"}>
												{row.openCount} open of {row.mismatchCount}
											</Badge>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	)
}

function ImportSection({ demoMode }: { demoMode: boolean }) {
	const importFile = useImportSettlementMutation()
	const generate = useGenerateDemoSettlementMutation()
	const [generated, setGenerated] = useState<DemoSettlementFile | null>(null)
	const [error, setError] = useState<string | null>(null)

	async function importContent(fileName: string, content: string) {
		setError(null)
		try {
			const batch = await importFile.mutateAsync({ parserCode: "demo-csv", fileName, content })
			toast.success(
				`Imported ${batch.fileName}: ${batch.matchedCount} matched, ${batch.mismatchCount} to review`
			)
			setGenerated(null)
		} catch (caught) {
			setError(errorText(caught, "Importing a settlement file"))
		}
	}

	async function upload(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const file = new FormData(event.currentTarget).get("file")
		if (!(file instanceof File) || file.size === 0) {
			setError("Choose a settlement file first")
			return
		}
		await importContent(file.name, await file.text())
		event.currentTarget.reset()
	}

	async function makeDemoFile(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setError(null)
		const data = new FormData(event.currentTarget)
		const count = (name: string) => Number(data.get(name) ?? 0)
		try {
			setGenerated(
				await generate.mutateAsync({
					providerCode: String(data.get("providerCode")),
					settlementDate: String(data.get("settlementDate")),
					mismatches: {
						amount: count("amount"),
						missing: count("missing"),
						unknown: count("unknown"),
						duplicate: count("duplicate"),
					},
				})
			)
		} catch (caught) {
			setError(errorText(caught, "Generating a demo settlement file"))
		}
	}

	return (
		<section className="flex flex-col gap-3" aria-labelledby="settlement-import-heading">
			<h2 id="settlement-import-heading" className="text-lg font-semibold">
				Import a settlement file
			</h2>
			<form
				onSubmit={upload}
				className="bg-card flex flex-wrap items-end gap-3 rounded-xl border p-4"
			>
				<div className="flex min-w-64 flex-1 flex-col gap-1">
					<Label htmlFor="settlement-file">Settlement file (demo CSV)</Label>
					<Input id="settlement-file" name="file" type="file" accept=".csv,text/csv" />
				</div>
				<Button type="submit" disabled={importFile.isPending}>
					{importFile.isPending ? "Importing…" : "Import"}
				</Button>
			</form>

			{demoMode ? (
				<form
					onSubmit={makeDemoFile}
					className="flex flex-col gap-3 rounded-xl border border-amber-500 bg-amber-50 p-4 dark:bg-amber-950/30"
					aria-label="Generate a demo settlement file"
				>
					<p className="text-sm font-medium">
						<DemoMarker className="mr-2" />
						Generate a settlement file from the demo payments of one day. Add mismatches to show how
						they are flagged.
					</p>
					<div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
						<div className="flex flex-col gap-1">
							<Label htmlFor="demo-provider">Provider</Label>
							<select id="demo-provider" name="providerCode" className={field}>
								{DEMO_PROVIDERS.map(code => (
									<option key={code} value={code}>
										{code}
									</option>
								))}
							</select>
						</div>
						<div className="flex flex-col gap-1">
							<Label htmlFor="demo-date">Day</Label>
							<Input id="demo-date" name="settlementDate" type="date" defaultValue={manilaDay()} />
						</div>
						{(
							[
								["amount", "Wrong amounts"],
								["missing", "Left out"],
								["duplicate", "Listed twice"],
								["unknown", "Unknown numbers"],
							] as const
						).map(([name, label]) => (
							<div key={name} className="flex flex-col gap-1">
								<Label htmlFor={`demo-${name}`}>{label}</Label>
								<Input
									id={`demo-${name}`}
									name={name}
									type="number"
									min={0}
									max={20}
									defaultValue={0}
								/>
							</div>
						))}
					</div>
					<div>
						<Button type="submit" variant="outline" disabled={generate.isPending}>
							{generate.isPending ? "Generating…" : "Generate demo file"}
						</Button>
					</div>
					{generated ? (
						<div className="flex flex-col gap-2 text-sm" role="status">
							<p>
								{generated.fileName}: {generated.paymentCount} demo payments; injected{" "}
								{generated.injected.amount} wrong amounts, {generated.injected.missing} left out,{" "}
								{generated.injected.duplicate} listed twice, {generated.injected.unknown} unknown.
							</p>
							<pre className="bg-background max-h-48 overflow-auto rounded border p-2 text-xs">
								{generated.content}
							</pre>
							<div className="flex flex-wrap gap-2">
								<Button
									type="button"
									disabled={importFile.isPending}
									onClick={() => void importContent(generated.fileName, generated.content)}
								>
									Import this file
								</Button>
								<a
									className="text-sm underline"
									download={generated.fileName}
									href={`data:text/csv;charset=utf-8,${encodeURIComponent(generated.content)}`}
								>
									Download
								</a>
							</div>
						</div>
					) : null}
				</form>
			) : null}

			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
		</section>
	)
}

function BatchesSection() {
	const batches = useSettlementBatchesQuery()
	const [openId, setOpenId] = useState<number | null>(null)

	return (
		<section className="flex flex-col gap-3" aria-labelledby="settlement-batches-heading">
			<h2 id="settlement-batches-heading" className="text-lg font-semibold">
				Imported files
			</h2>
			{batches.isPending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading imported files…
				</p>
			) : batches.isError ? (
				<p role="alert" className="text-sm">
					{batches.error.message}
				</p>
			) : batches.data.batches.length === 0 ? (
				<p className="bg-card rounded-xl border p-6 text-sm">No settlement file imported yet.</p>
			) : (
				<ul className="flex flex-col gap-3">
					{batches.data.batches.map(batch => (
						<li key={batch.id} className="bg-card flex flex-col gap-3 rounded-xl border p-4">
							<div className="flex flex-wrap items-center justify-between gap-3 text-sm">
								<span className="flex flex-col gap-1">
									<span className="font-semibold">
										{batch.settlementDate} · {batch.providerCode}
										{batch.isSimulated ? <DemoMarker className="ml-2" /> : null}
									</span>
									<span className="text-muted-foreground">
										{batch.fileName} · {batch.lineCount} lines · settled{" "}
										{pesos(batch.settledTotalCentavos)}, expected{" "}
										{pesos(batch.expectedTotalCentavos)}
									</span>
								</span>
								<span className="flex items-center gap-2">
									<Badge variant="secondary">{batch.matchedCount} matched</Badge>
									{batch.mismatchCount ? (
										<Badge variant={batch.openCount ? "destructive" : "secondary"}>
											{batch.openCount} open of {batch.mismatchCount}
										</Badge>
									) : null}
									<Button
										type="button"
										variant="outline"
										size="sm"
										aria-expanded={openId === batch.id}
										onClick={() => setOpenId(openId === batch.id ? null : batch.id)}
									>
										{openId === batch.id ? "Hide lines" : "Show lines"}
									</Button>
								</span>
							</div>
							{openId === batch.id ? <BatchLines batchId={batch.id} /> : null}
						</li>
					))}
				</ul>
			)}
		</section>
	)
}

function BatchLines({ batchId }: { batchId: number }) {
	const batch = useSettlementBatchQuery(batchId)
	if (batch.isPending) {
		return (
			<p className="text-muted-foreground text-sm" role="status">
				Loading lines…
			</p>
		)
	}
	if (batch.isError) {
		return (
			<p role="alert" className="text-sm">
				{batch.error.message}
			</p>
		)
	}
	return (
		<div className="overflow-x-auto">
			<table className="w-full text-sm">
				<thead className="text-left">
					<tr>
						<th className="p-2">Line</th>
						<th className="p-2">Transaction No.</th>
						<th className="p-2 text-right">Settled</th>
						<th className="p-2 text-right">Expected</th>
						<th className="p-2">Result</th>
					</tr>
				</thead>
				<tbody>
					{batch.data.lines.map(line => (
						<LineRow key={line.id} line={line} />
					))}
				</tbody>
			</table>
		</div>
	)
}

function LineRow({ line }: { line: SettlementLine }) {
	const [resolving, setResolving] = useState(false)
	const open = line.status !== "matched" && line.resolution === null
	return (
		<>
			<tr className="border-t align-top">
				<td className="p-2">{line.lineNumber ?? "—"}</td>
				<td className="p-2 font-mono">{line.providerReference}</td>
				<td className="p-2 text-right">{pesos(line.settledAmountCentavos)}</td>
				<td className="p-2 text-right">{pesos(line.expectedAmountCentavos)}</td>
				<td className="p-2">
					<span className="flex flex-wrap items-center gap-2">
						<Badge variant={line.status === "matched" ? "secondary" : "destructive"}>
							{STATUS_LABELS[line.status]}
						</Badge>
						{line.resolution ? (
							<span className="text-muted-foreground">
								{RESOLUTION_LABELS[line.resolution]}: {line.resolutionNote}
							</span>
						) : null}
						{open && !resolving ? (
							<Button type="button" size="sm" variant="outline" onClick={() => setResolving(true)}>
								Resolve
							</Button>
						) : null}
					</span>
				</td>
			</tr>
			{resolving ? (
				<tr>
					<td colSpan={5} className="p-2">
						<ResolveLineForm line={line} onDone={() => setResolving(false)} />
					</td>
				</tr>
			) : null}
		</>
	)
}

function ResolveLineForm({ line, onDone }: { line: SettlementLine; onDone: () => void }) {
	const resolve = useResolveSettlementLineMutation()
	const [resolution, setResolution] = useState<SettlementResolution>("accepted")
	const [note, setNote] = useState("")
	const [error, setError] = useState<string | null>(null)

	async function submit(event: FormEvent) {
		event.preventDefault()
		setError(null)
		try {
			await resolve.mutateAsync({ lineId: line.id, resolution, note })
			toast.success(`Resolved ${line.providerReference}`)
			onDone()
		} catch (caught) {
			setError(errorText(caught, "Resolving a settlement mismatch"))
		}
	}

	return (
		<form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
			<div className="flex flex-col gap-1">
				<Label htmlFor={`resolution-${line.id}`}>Resolution</Label>
				<select
					id={`resolution-${line.id}`}
					className={field}
					value={resolution}
					onChange={event => setResolution(event.target.value as SettlementResolution)}
				>
					{SETTLEMENT_RESOLUTIONS.map(value => (
						<option key={value} value={value}>
							{RESOLUTION_LABELS[value]}
						</option>
					))}
				</select>
			</div>
			<div className="flex min-w-64 flex-1 flex-col gap-1">
				<Label htmlFor={`note-${line.id}`}>Note</Label>
				<Input
					id={`note-${line.id}`}
					value={note}
					onChange={event => setNote(event.target.value)}
					maxLength={1000}
					placeholder="What was done"
					required
				/>
			</div>
			<Button type="submit" disabled={resolve.isPending}>
				{resolve.isPending ? "Saving…" : "Save"}
			</Button>
			<Button type="button" variant="ghost" onClick={onDone}>
				Cancel
			</Button>
			{error ? (
				<p role="alert" className="text-destructive w-full text-sm">
					{error}
				</p>
			) : null}
		</form>
	)
}
