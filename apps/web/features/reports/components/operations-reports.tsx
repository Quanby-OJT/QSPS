"use client"

import { useState, type FormEvent } from "react"
import { File01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery } from "@tanstack/react-query"

import type {
	OperationsReport,
	OperationsReportExport,
	OperationsReportQuery,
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
const field = "border-input bg-background h-9 rounded-md border px-3 text-sm"

const exportFormats = [
	["csv", "CSV"],
	["xlsx", "Excel"],
	["pdf", "PDF"],
] as const

type ErrorBody = {
	message?: string
	error?: { message?: string }
	data?: { issues?: { message?: string }[] }
}

function queryString(input: OperationsReportQuery) {
	const params = new URLSearchParams({
		kind: input.kind,
		period: input.period,
		date: input.date,
		groupBy: input.groupBy,
	})
	if (input.locationId !== undefined) params.set("locationId", String(input.locationId))
	if (input.serviceCategoryId !== undefined) {
		params.set("serviceCategoryId", String(input.serviceCategoryId))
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

async function download(input: OperationsReportExport) {
	const { format, ...query } = input
	const params = queryString(query)
	params.set("format", format)
	const file = await read<{ fileName: string; mimeType: string; contentBase64: string }>(
		`/reports/operations/export?${params}`
	)
	const bytes = Uint8Array.from(atob(file.contentBase64), character => character.charCodeAt(0))
	const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }))
	const link = document.createElement("a")
	link.href = url
	link.download = file.fileName
	document.body.appendChild(link)
	link.click()
	link.remove()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** RPT-3: schedule utilization, vaccinations and documents issued, within the caller's Scope. */
export function OperationsReports() {
	const [kind, setKind] = useState<OperationsReportQuery["kind"]>("schedule")
	const [applied, setApplied] = useState<OperationsReportQuery | null>(null)
	const hydrated = useHydrated()
	const locations = useLocationsQuery()
	const categories = useServiceCategoriesQuery()

	const report = useQuery({
		queryKey: ["operations-reports", applied],
		enabled: applied !== null,
		// A refusal will not change on retry, and each retried 403 is audited again.
		retry: false,
		queryFn: async () => {
			if (!applied) throw new Error("Choose a period and run the report.")
			return read<OperationsReport>(`/reports/operations?${queryString(applied)}`)
		},
	})
	const exportReport = useMutation({ mutationFn: download })
	const forbidden = report.error instanceof ApiError && report.error.status === 403

	function run(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		const locationId = data.get("locationId")
		const serviceCategoryId = data.get("serviceCategoryId")
		const next: OperationsReportQuery = {
			kind,
			date: String(data.get("date")),
			period: data.get("period") as OperationsReportQuery["period"],
			groupBy: kind === "schedule" && data.get("groupBy") === "day" ? "day" : "slot",
			locationId: locationId ? Number(locationId) : undefined,
			serviceCategoryId: serviceCategoryId ? Number(serviceCategoryId) : undefined,
		}
		exportReport.reset()
		if (applied && queryString(applied).toString() === queryString(next).toString()) {
			void report.refetch()
		} else {
			setApplied(next)
		}
	}

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={File01Icon}
				title="Operations reports"
				description="Schedule utilization, vaccinations and documents issued, for any day, week, month or year (Asia/Manila), within your Scope."
			/>

			{forbidden ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={File01Icon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>You do not have access to operations reports</EmptyTitle>
						<EmptyDescription>
							Operations reports need the reports.operations:read permission. Ask an administrator
							if you need it. This attempt has been recorded.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<>
					<section className="bg-card rounded-xl border p-4" aria-labelledby="operations-filters">
						<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
						<h2 id="operations-filters" className="text-lg font-bold tracking-tight">
							Report
						</h2>
						<form className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={run}>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="operations-kind">Report</Label>
								<select
									id="operations-kind"
									className={field}
									value={kind}
									onChange={event => setKind(event.target.value as OperationsReportQuery["kind"])}
								>
									<option value="schedule">Schedule utilization</option>
									<option value="vaccinations">Vaccinations</option>
									<option value="documents">Documents issued</option>
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="operations-period">Period</Label>
								<select id="operations-period" className={field} name="period" defaultValue="month">
									<option value="day">Day</option>
									<option value="week">Week</option>
									<option value="month">Month</option>
									<option value="year">Year</option>
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="operations-date">Date in period (Manila)</Label>
								<input id="operations-date" className={field} type="date" name="date" required />
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="operations-location">Location</Label>
								<select id="operations-location" className={field} name="locationId">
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
								<Label htmlFor="operations-category">Service category</Label>
								<select id="operations-category" className={field} name="serviceCategoryId">
									<option value="">All categories in scope</option>
									{hydrated &&
										categories.data?.map(category => (
											<option key={category.id} value={category.id}>
												{category.name}
											</option>
										))}
								</select>
							</div>
							{kind === "schedule" ? (
								<div className="flex flex-col gap-1.5">
									<Label htmlFor="operations-group">Group schedules by</Label>
									<select id="operations-group" className={field} name="groupBy">
										<option value="slot">Slot</option>
										<option value="day">Day</option>
									</select>
								</div>
							) : null}
							<div className="sm:col-span-2 lg:col-span-3">
								<Button type="submit" disabled={report.isFetching || exportReport.isPending}>
									{report.isFetching ? "Running..." : "Run report"}
								</Button>
							</div>
						</form>
					</section>

					{report.isFetching ? (
						<Skeleton
							className="h-48 w-full rounded-xl"
							role="status"
							aria-label="Loading report"
						/>
					) : report.error ? (
						<div
							className="border-destructive/30 bg-destructive/5 rounded-lg border p-4"
							role="alert"
						>
							<p className="text-sm font-medium">Could not run the report.</p>
							<p className="text-muted-foreground mt-1 text-sm">{report.error.message}</p>
						</div>
					) : report.data && applied ? (
						<section className="bg-card rounded-xl border p-4" aria-labelledby="operations-result">
							<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 id="operations-result" className="text-lg font-bold tracking-tight">
										{report.data.title}
									</h2>
									<p className="text-muted-foreground text-sm">
										{applied.period} of {applied.date} (Manila)
									</p>
								</div>
								<div className="flex flex-wrap gap-2">
									{exportFormats.map(([format, text]) => (
										<Button
											key={format}
											type="button"
											variant="outline"
											size="sm"
											disabled={exportReport.isPending}
											onClick={() => exportReport.mutate({ ...applied, format })}
										>
											Export {text}
										</Button>
									))}
								</div>
							</div>
							{exportReport.error ? (
								<p className="text-destructive mt-2 text-sm" role="alert">
									{exportReport.error.message}
								</p>
							) : null}
							{report.data.rows.length === 0 ? (
								<p className="text-muted-foreground mt-3 text-sm">
									No records match these filters.
								</p>
							) : (
								<div className="mt-3 overflow-x-auto">
									<table className="w-full text-left text-sm">
										<thead>
											<tr className="text-muted-foreground text-xs">
												{report.data.columns.map(column => (
													<th
														key={column}
														scope="col"
														className="py-2 pr-3 font-medium whitespace-nowrap"
													>
														{column}
													</th>
												))}
											</tr>
										</thead>
										<tbody>
											{report.data.rows.map((row, index) => (
												<tr key={index} className="border-t">
													{row.map((cell, column) => (
														<td key={column} className="py-2 pr-3 whitespace-nowrap">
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
				</>
			)}
		</section>
	)
}
