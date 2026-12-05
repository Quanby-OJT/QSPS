"use client"

import { useState, type FormEvent } from "react"
import { File01Icon } from "@hugeicons/core-free-icons"
import { useQuery } from "@tanstack/react-query"

import type {
	SalesReport as Report,
	SalesReportQuery,
	SalesReportRow,
	SalesReportTotals,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Button } from "@/core/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/core/components/ui/empty"
import { Label } from "@/core/components/ui/label"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { DemoMarker } from "@/features/demo/components/demo-banner"
import { useLocationsQuery } from "@/features/locations/api/locations.hooks"
import { useServiceCategoriesQuery } from "@/features/services/api/services.hooks"
import { env } from "@/env"

const api = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}/reports/sales`
const field = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const dateTime = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})
const formats = [
	["csv", "CSV"],
	["xlsx", "Excel"],
	["pdf", "PDF"],
] as const

/** RON-290: the demo-payments filter; "" means include everything (the default). */
function readSimulated(value: FormDataEntryValue | null): SalesReportQuery["simulated"] {
	return value === "exclude" || value === "only" ? value : undefined
}

function params(query: SalesReportQuery) {
	return new URLSearchParams(
		Object.entries(query).flatMap(([key, value]) =>
			value === undefined ? [] : [[key, String(value)]]
		)
	)
}

async function read(query: SalesReportQuery, signal: AbortSignal): Promise<Report> {
	const response = await fetch(`${api}?${params(query)}`, {
		credentials: "include",
		cache: "no-store",
		signal,
	})
	if (!response.ok)
		throw new ApiError(response.status, `The sales report request failed (${response.status}).`)
	return response.json() as Promise<Report>
}

function Amounts({ totals }: { totals: Omit<SalesReportTotals, "count"> }) {
	return (
		<>
			<td className="px-3 py-2 text-right">{money.format(totals.feeCentavos / 100)}</td>
			<td className="px-3 py-2 text-right">{money.format(totals.convenienceFeeCentavos / 100)}</td>
			<td className="px-3 py-2 text-right">{money.format(totals.totalCentavos / 100)}</td>
		</>
	)
}

function PaymentTable({
	rows,
	label,
	settled = false,
}: {
	rows: SalesReportRow[]
	label: string
	/** RPT-2: refunds and forfeitures show when they were settled and the original payment date. */
	settled?: boolean
}) {
	if (!rows.length) return <p className="text-muted-foreground text-sm">No matching payments.</p>
	return (
		<div className="overflow-x-auto rounded-lg border">
			<table className="w-full text-sm" aria-label={label}>
				<thead className="bg-muted/50">
					<tr>
						{[
							...(settled
								? ["Settled (Manila)", "Original payment (Manila)"]
								: ["Received (Manila)"]),
							"Receipt number",
							"Transaction number",
							"Reference number",
							"Client",
							"Services",
							"Channel",
							"Collector",
							"Status",
						].map(header => (
							<th className="px-3 py-2 text-left" scope="col" key={header}>
								{header}
							</th>
						))}
						{["Fee", "Convenience fee", "Total"].map(header => (
							<th className="px-3 py-2 text-right" scope="col" key={header}>
								{header}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map(row => (
						<tr key={row.paymentId} className="border-t">
							{settled && (
								<td className="px-3 py-2">
									{row.adjustedAt ? dateTime.format(new Date(row.adjustedAt)) : "\u2014"}
								</td>
							)}
							<td className="px-3 py-2">{dateTime.format(new Date(row.receivedAt))}</td>
							<td className="px-3 py-2">{row.receiptNumber ?? "—"}</td>
							<td className="px-3 py-2 font-mono text-xs">
								{row.transactionNumber ?? "—"}
								{row.isSimulated ? <DemoMarker className="ml-2" /> : null}
							</td>
							<td className="px-3 py-2">{row.referenceNumber}</td>
							<td className="px-3 py-2">{row.client}</td>
							<td className="px-3 py-2">{row.services.join(", ")}</td>
							<td className="px-3 py-2">{row.channel}</td>
							<td className="px-3 py-2">{row.cashier ?? "—"}</td>
							<td className="px-3 py-2">
								{row.section === "collection"
									? "Collected"
									: row.section === "refund"
										? "Refunded"
										: "Forfeited"}
							</td>
							<Amounts totals={row} />
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}

function Pages({
	page,
	count,
	size,
	onChange,
	label,
}: {
	page: number
	count: number
	size: number
	onChange: (page: number) => void
	label: string
}) {
	const pages = Math.ceil(count / size)
	if (pages <= 1 && page === 1) return null
	return (
		<nav className="flex items-center justify-end gap-3" aria-label={label}>
			<Button
				type="button"
				size="sm"
				variant="outline"
				disabled={page <= 1}
				onClick={() => onChange(page - 1)}
			>
				Previous
			</Button>
			<span className="text-muted-foreground text-sm">
				Page {page} of {Math.max(1, pages)}
			</span>
			<Button
				type="button"
				size="sm"
				variant="outline"
				disabled={page >= pages}
				onClick={() => onChange(page + 1)}
			>
				Next
			</Button>
		</nav>
	)
}

export function SalesReport() {
	const hydrated = useHydrated()
	const locations = useLocationsQuery()
	const categories = useServiceCategoriesQuery()
	const [applied, setApplied] = useState<SalesReportQuery | null>(null)
	const [formError, setFormError] = useState("")
	const report = useQuery({
		queryKey: ["sales-report", applied],
		enabled: applied !== null,
		retry: false,
		gcTime: 0,
		queryFn: ({ signal }) => {
			if (!applied) throw new Error("Choose a date range.")
			return read(applied, signal)
		},
	})

	function run(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		const dateFrom = String(data.get("dateFrom"))
		const dateTo = String(data.get("dateTo"))
		if (dateFrom > dateTo) {
			setFormError("End date must be on or after the start date.")
			return
		}
		setFormError("")
		const location = data.get("locationId")
		const category = data.get("serviceCategoryId")
		const next: SalesReportQuery = {
			dateFrom,
			dateTo,
			locationId: location ? Number(location) : undefined,
			serviceCategoryId: category ? Number(category) : undefined,
			channel: String(data.get("channel")).trim() || undefined,
			cashier: String(data.get("cashier")).trim() || undefined,
			simulated: readSimulated(data.get("simulated")),
			collectionsPage: 1,
			adjustmentsPage: 1,
		}
		if (applied && params(applied).toString() === params(next).toString()) void report.refetch()
		else setApplied(next)
	}

	const result = report.data
	const forbidden = report.error instanceof ApiError && report.error.status === 403

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={File01Icon}
				title="Sales and collections"
				description="Review payments and reconcile collections by date range in Manila time."
			/>
			<form
				className="bg-card grid gap-4 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-3"
				onSubmit={run}
			>
				{[
					["dateFrom", "Start date"],
					["dateTo", "End date"],
				].map(([name, label]) => (
					<div className="space-y-1.5" key={name}>
						<Label htmlFor={name}>{label}</Label>
						<input
							id={name}
							name={name}
							type="date"
							className={field}
							required
							min="1900-01-01"
							max="9998-12-31"
						/>
					</div>
				))}
				<div className="space-y-1.5">
					<Label htmlFor="locationId">Location</Label>
					<select id="locationId" name="locationId" className={field}>
						<option value="">All locations in scope</option>
						{hydrated &&
							locations.data?.map(location => (
								<option key={location.id} value={location.id}>
									{location.name}
								</option>
							))}
					</select>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="serviceCategoryId">Service category</Label>
					<select id="serviceCategoryId" name="serviceCategoryId" className={field}>
						<option value="">All categories in scope</option>
						{hydrated &&
							categories.data?.map(category => (
								<option key={category.id} value={category.id}>
									{category.name}
								</option>
							))}
					</select>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="channel">Payment channel code</Label>
					<input
						id="channel"
						name="channel"
						className={field}
						maxLength={80}
						placeholder="All channels"
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="cashier">Cashier name</Label>
					<input
						id="cashier"
						name="cashier"
						className={field}
						maxLength={200}
						placeholder="All cashiers"
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="simulated">Demo payments</Label>
					<select id="simulated" name="simulated" className={field} defaultValue="">
						<option value="">Include demo payments</option>
						<option value="exclude">Exclude demo payments</option>
						<option value="only">Only demo payments</option>
					</select>
				</div>
				<div className="sm:col-span-2 lg:col-span-3">
					{formError && (
						<p role="alert" className="text-destructive mb-2 text-sm">
							{formError}
						</p>
					)}
					<Button type="submit" disabled={report.isFetching}>
						Run report
					</Button>
				</div>
			</form>

			{report.isFetching && !result && (
				<Skeleton className="h-32 w-full" aria-label="Loading sales report" />
			)}
			{forbidden && (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>You do not have access to sales reports</EmptyTitle>
						<EmptyDescription>
							Ask an administrator if you need access. This attempt has been recorded.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
			{report.isError && !forbidden && (
				<p role="alert" className="text-destructive text-sm">
					{report.error.message}
				</p>
			)}
			{result && applied && !report.isError && (
				<>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p className="text-muted-foreground text-sm">
							{applied.dateFrom} to {applied.dateTo} (Manila)
						</p>
						<div className="flex flex-wrap gap-2">
							{formats.map(([format, name]) => {
								const query = params(applied)
								query.delete("collectionsPage")
								query.delete("adjustmentsPage")
								query.set("format", format)
								return (
									<Button
										key={format}
										nativeButton={false}
										render={<a href={`${api}/export?${query}`} target="_blank" rel="noreferrer" />}
										size="sm"
										variant="outline"
									>
										Export {name}
									</Button>
								)
							})}
						</div>
					</div>
					<section
						className="bg-card space-y-3 rounded-xl border p-4"
						aria-labelledby="sales-collections"
					>
						<h2 id="sales-collections" className="text-lg font-bold">
							Collections
						</h2>
						<PaymentTable rows={result.collections} label="Collected payments" />
						<Pages
							label="Collections pages"
							page={applied.collectionsPage}
							size={result.pageSize}
							count={result.collected.count}
							onChange={collectionsPage => setApplied({ ...applied, collectionsPage })}
						/>
						<div className="overflow-x-auto">
							<table className="w-full text-sm" aria-label="Collection subtotals">
								<thead>
									<tr>
										<th className="px-3 py-2 text-left" scope="col">
											Payment channel
										</th>
										<th className="px-3 py-2 text-right" scope="col">
											Payments
										</th>
										<th className="px-3 py-2 text-right" scope="col">
											Fee
										</th>
										<th className="px-3 py-2 text-right" scope="col">
											Convenience fee
										</th>
										<th className="px-3 py-2 text-right" scope="col">
											Total
										</th>
									</tr>
								</thead>
								<tbody>
									{result.channelSubtotals.map(subtotal => (
										<tr className="border-t" key={subtotal.channel}>
											<th className="px-3 py-2 text-left font-normal" scope="row">
												{subtotal.channel}
											</th>
											<td className="px-3 py-2 text-right">{subtotal.count}</td>
											<Amounts totals={subtotal} />
										</tr>
									))}
								</tbody>
								<tfoot>
									<tr className="border-t font-semibold">
										<th className="px-3 py-2 text-left" scope="row">
											Total collected
										</th>
										<td className="px-3 py-2 text-right">{result.collected.count}</td>
										<Amounts totals={result.collected} />
									</tr>
								</tfoot>
							</table>
						</div>
					</section>
					<section
						className="bg-card space-y-3 rounded-xl border p-4"
						aria-labelledby="sales-adjustments"
					>
						<h2 id="sales-adjustments" className="text-lg font-bold">
							Refunds and forfeitures
						</h2>
						<p className="text-muted-foreground text-sm">
							Counted in the range they were settled, so closed periods stay fixed. Each line shows
							its original payment date.
						</p>
						<PaymentTable
							rows={result.adjustments}
							label="Refunded and forfeited payments"
							settled
						/>
						<Pages
							label="Refund and forfeiture pages"
							page={applied.adjustmentsPage}
							size={result.pageSize}
							count={result.refunds.count + result.forfeitures.count}
							onChange={adjustmentsPage => setApplied({ ...applied, adjustmentsPage })}
						/>
						<dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
							<div>
								<dt>Refund subtotal</dt>
								<dd>
									{money.format(result.refunds.totalCentavos / 100)} ({result.refunds.count})
								</dd>
							</div>
							<div>
								<dt>Forfeiture subtotal</dt>
								<dd>
									{money.format(result.forfeitures.totalCentavos / 100)} ({result.forfeitures.count}
									)
								</dd>
							</div>
						</dl>
						<p className="text-sm font-semibold">
							Net collections (collected, less refunds and forfeitures settled in this range):{" "}
							{money.format(result.net.totalCentavos / 100)}
						</p>
					</section>
				</>
			)}
		</section>
	)
}
