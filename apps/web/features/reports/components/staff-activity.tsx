"use client"

import { useState, type FormEvent } from "react"
import { File01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery } from "@tanstack/react-query"

import type {
	StaffActivityDetail,
	StaffActivityExportQuery,
	StaffActivityFilters,
	StaffActivitySummary,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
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
import { useLocationsQuery } from "@/features/locations/api/locations.hooks"
import { useServiceCategoriesQuery } from "@/features/services/api/services.hooks"
import { env } from "@/env"

const API = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`
const PATH = "/reports/staff-activity"
const field = "border-input bg-background h-9 rounded-md border px-3 text-sm"

const formats = [
	["csv", "CSV"],
	["xlsx", "Excel"],
	["pdf", "PDF"],
] as const

const summaryColumns = [
	"Staff member",
	"Check-ins",
	"Cleared",
	"Returned",
	"Rejected",
	"Documents issued",
	"Walk-ins",
	"Payments",
	"Collected",
] as const

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const manilaTime = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

const actionNames: Record<string, string> = {
	"booking_item.check_in": "Checked in client",
	"assessment.create": "Recorded assessment",
	"assessment.approve": "Approved assessment",
	"assessment.send_back": "Returned assessment",
	"assessment.override": "Overrode assessment",
	"document.issue": "Issued document",
	"document.reissue": "Reissued document",
	"booking.create": "Encoded walk-in",
	"payment.collect_onsite": "Collected onsite payment",
}

type ErrorBody = {
	message?: string
	error?: { message?: string }
	data?: { issues?: { message?: string }[] }
}

function paramsFor(filters: StaffActivityFilters) {
	const params = new URLSearchParams({ period: filters.period, date: filters.date })
	if (filters.locationId !== undefined) params.set("locationId", String(filters.locationId))
	if (filters.serviceCategoryId !== undefined) {
		params.set("serviceCategoryId", String(filters.serviceCategoryId))
	}
	return params
}

async function read<T>(path: string): Promise<T> {
	const response = await fetch(`${API}${path}`, { credentials: "include", cache: "no-store" })
	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			const body = (await response.json()) as ErrorBody
			message = body?.data?.issues?.[0]?.message ?? body?.message ?? body?.error?.message ?? message
		} catch {
			// Error bodies may be empty or non-JSON.
		}
		throw new ApiError(response.status, message)
	}
	return (await response.json()) as T
}

async function download({ format, ...filters }: StaffActivityExportQuery) {
	const params = paramsFor(filters)
	params.set("format", format)
	const file = await read<{ mimeType: string; fileName: string; contentBase64: string }>(
		`${PATH}/export?${params}`
	)
	const bytes = Uint8Array.from(atob(file.contentBase64), value => value.charCodeAt(0))
	const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }))
	const link = document.createElement("a")
	link.href = url
	link.download = file.fileName
	document.body.appendChild(link)
	link.click()
	link.remove()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
/** RPT-5: work handled by each staff member, within the caller's Scope. */
export function StaffActivity() {
	const hydrated = useHydrated()
	const locations = useLocationsQuery()
	const categories = useServiceCategoriesQuery()
	const [filters, setFilters] = useState<StaffActivityFilters | null>(null)
	const [staffId, setStaffId] = useState<string | null>(null)
	const [before, setBefore] = useState<number | null>(null)

	const summary = useQuery({
		queryKey: ["staff-activity", filters],
		enabled: filters !== null,
		// A refusal will not change on retry, and each retried 403 is audited again.
		retry: false,
		queryFn: async () => {
			if (!filters) throw new Error("Choose a reporting period.")
			return read<StaffActivitySummary>(`${PATH}?${paramsFor(filters)}`)
		},
	})

	const detail = useQuery({
		queryKey: ["staff-activity-detail", filters, staffId, before],
		enabled: filters !== null && staffId !== null,
		retry: false,
		queryFn: async () => {
			if (!filters || !staffId) throw new Error("Choose a staff member.")
			const params = paramsFor(filters)
			params.set("staffId", staffId)
			if (before !== null) params.set("before", String(before))
			return read<StaffActivityDetail>(`${PATH}/detail?${params}`)
		},
	})

	const exportReport = useMutation({ mutationFn: download })
	const forbidden = summary.error instanceof ApiError && summary.error.status === 403
	const selected = summary.data?.rows.find(row => row.staffId === staffId)
	const nextBefore = detail.data?.nextBefore ?? null

	function run(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		const location = data.get("locationId")
		const category = data.get("serviceCategoryId")
		const next: StaffActivityFilters = {
			date: String(data.get("date")),
			period: data.get("period") as StaffActivityFilters["period"],
			locationId: location ? Number(location) : undefined,
			serviceCategoryId: category ? Number(category) : undefined,
		}
		setStaffId(null)
		setBefore(null)
		exportReport.reset()
		if (filters && String(paramsFor(filters)) === String(paramsFor(next))) {
			void summary.refetch()
		} else {
			setFilters(next)
		}
	}

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={File01Icon}
				title="Staff activity"
				description="Check-ins, assessments, documents, walk-ins and collections per staff member, for any day, week, month or year (Asia/Manila), within your Scope."
			/>

			{forbidden ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={File01Icon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>You do not have access to staff activity</EmptyTitle>
						<EmptyDescription>
							Staff activity needs the reports.operations:read permission. Ask an administrator if
							you need it. This attempt has been recorded.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<>
					<section
						className="bg-card rounded-xl border p-4"
						aria-labelledby="staff-activity-filters"
					>
						<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
						<h2 id="staff-activity-filters" className="text-lg font-bold tracking-tight">
							Report
						</h2>
						<form className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={run}>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="staff-activity-period">Period</Label>
								<select
									id="staff-activity-period"
									className={field}
									name="period"
									defaultValue="month"
								>
									<option value="day">Day</option>
									<option value="week">Week</option>
									<option value="month">Month</option>
									<option value="year">Year</option>
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="staff-activity-date">Date in period (Manila)</Label>
								<input
									id="staff-activity-date"
									className={field}
									type="date"
									name="date"
									required
								/>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="staff-activity-location">Location</Label>
								<select id="staff-activity-location" className={field} name="locationId">
									<option value="">All locations in scope</option>
									{hydrated &&
										locations.data?.map(location => (
											<option key={location.id} value={location.id}>
												{location.name}
											</option>
										))}
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="staff-activity-category">Service category</Label>
								<select id="staff-activity-category" className={field} name="serviceCategoryId">
									<option value="">All categories in scope</option>
									{hydrated &&
										categories.data?.map(category => (
											<option key={category.id} value={category.id}>
												{category.name}
											</option>
										))}
								</select>
							</div>
							<div className="sm:col-span-2 lg:col-span-4">
								<Button type="submit" disabled={summary.isFetching || exportReport.isPending}>
									{summary.isFetching ? "Running..." : "Run report"}
								</Button>
							</div>
						</form>
					</section>
					{summary.isFetching ? (
						<Skeleton
							className="h-48 w-full rounded-xl"
							role="status"
							aria-label="Loading staff activity"
						/>
					) : summary.error ? (
						<div
							className="border-destructive/30 bg-destructive/5 rounded-lg border p-4"
							role="alert"
						>
							<p className="text-sm font-medium">Could not run the report.</p>
							<p className="text-muted-foreground mt-1 text-sm">{summary.error.message}</p>
						</div>
					) : summary.data && filters ? (
						<section
							className="bg-card rounded-xl border p-4"
							aria-labelledby="staff-activity-result"
						>
							<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 id="staff-activity-result" className="text-lg font-bold tracking-tight">
										Staff activity
									</h2>
									<p className="text-muted-foreground text-sm">
										{filters.period} of {filters.date} (Manila). Select a name to see the actions.
									</p>
								</div>
								<div className="flex flex-wrap gap-2">
									{formats.map(([format, name]) => (
										<Button
											key={format}
											type="button"
											variant="outline"
											size="sm"
											disabled={exportReport.isPending}
											onClick={() => exportReport.mutate({ ...filters, format })}
										>
											Export {name}
										</Button>
									))}
								</div>
							</div>
							{exportReport.error ? (
								<p className="text-destructive mt-2 text-sm" role="alert">
									{exportReport.error.message}
								</p>
							) : null}
							{summary.data.rows.length === 0 ? (
								<p className="text-muted-foreground mt-3 text-sm">No staff match these filters.</p>
							) : (
								<div className="mt-3 overflow-x-auto">
									<table className="w-full text-left text-sm">
										<thead>
											<tr className="text-muted-foreground text-xs">
												{summaryColumns.map(label => (
													<th
														key={label}
														scope="col"
														className="py-2 pr-3 font-medium whitespace-nowrap"
													>
														{label}
													</th>
												))}
											</tr>
										</thead>
										<tbody>
											{summary.data.rows.map(row => (
												<tr key={row.staffId} className="border-t">
													<td className="py-2 pr-3 whitespace-nowrap">
														<Button
															type="button"
															variant="link"
															className="h-auto p-0"
															aria-pressed={staffId === row.staffId}
															onClick={() => {
																setStaffId(row.staffId)
																setBefore(null)
															}}
														>
															{row.staffName}
														</Button>
													</td>
													{[
														row.checkIns,
														row.cleared,
														row.returned,
														row.rejected,
														row.documents,
														row.walkIns,
														row.payments,
														currency.format(row.collectedCentavos / 100),
													].map((cell, index) => (
														<td key={index} className="py-2 pr-3 whitespace-nowrap">
															{cell}
														</td>
													))}
												</tr>
											))}
										</tbody>
									</table>
								</div>
							)}
						</section>
					) : null}

					{selected && !summary.isFetching && !summary.error ? (
						<section
							className="bg-card rounded-xl border p-4"
							aria-labelledby="staff-activity-detail"
						>
							<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
							<h2 id="staff-activity-detail" className="text-lg font-bold tracking-tight">
								{selected.staffName}
							</h2>
							<p className="text-muted-foreground text-sm">
								Actions from the audit trail, newest first (Manila time).
							</p>
							{detail.isFetching ? (
								<Skeleton
									className="mt-3 h-32 w-full rounded-lg"
									role="status"
									aria-label="Loading actions"
								/>
							) : detail.error ? (
								<p className="text-destructive mt-3 text-sm" role="alert">
									{detail.error.message}
								</p>
							) : detail.data ? (
								<>
									{detail.data.rows.length === 0 ? (
										<p className="text-muted-foreground mt-3 text-sm">No actions in this period.</p>
									) : (
										<div className="mt-3 overflow-x-auto">
											<table className="w-full text-left text-sm">
												<thead>
													<tr className="text-muted-foreground text-xs">
														<th scope="col" className="py-2 pr-3 font-medium">
															Action
														</th>
														<th scope="col" className="py-2 pr-3 font-medium">
															Time (Manila)
														</th>
														<th scope="col" className="py-2 pr-3 font-medium">
															Reference Number
														</th>
													</tr>
												</thead>
												<tbody>
													{detail.data.rows.map(row => (
														<tr key={row.auditId} className="border-t">
															<td className="py-2 pr-3">{actionNames[row.action] ?? row.action}</td>
															<td className="py-2 pr-3 whitespace-nowrap">
																<time dateTime={row.at}>{manilaTime.format(new Date(row.at))}</time>
															</td>
															<td className="py-2 pr-3 font-mono whitespace-nowrap">
																{row.referenceNumber}
															</td>
														</tr>
													))}
												</tbody>
											</table>
										</div>
									)}
									<div className="mt-3 flex gap-2">
										{before !== null ? (
											<Button
												type="button"
												variant="outline"
												size="sm"
												onClick={() => setBefore(null)}
											>
												Newest actions
											</Button>
										) : null}
										{nextBefore !== null ? (
											<Button
												type="button"
												variant="outline"
												size="sm"
												onClick={() => setBefore(nextBefore)}
											>
												Older actions
											</Button>
										) : null}
									</div>
								</>
							) : null}
						</section>
					) : null}
				</>
			)}
		</section>
	)
}
