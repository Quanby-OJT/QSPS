"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import type {
	OperationsReport,
	OperationsReportExport,
	OperationsReportQuery,
} from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { useLocationsQuery } from "@/features/locations/api/locations.hooks"
import { useServiceCategoriesQuery } from "@/features/services/api/services.hooks"
import { env } from "@/env"

const API = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`
const field = "border-input bg-background h-9 rounded-md border px-3 text-sm"
const label = "flex flex-col gap-1.5 text-sm font-medium"

const exportFormats = [
	["csv", "CSV"],
	["xlsx", "Excel"],
	["pdf", "PDF"],
] as const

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
	const response = await fetch(`${API}${path}`, {
		credentials: "include",
		cache: "no-store",
	})
	if (response.status === 403) throw new Error("You do not have access to operations reports.")
	if (!response.ok) throw new Error("The report request failed. Try again.")
	return response.json() as Promise<T>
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
	link.click()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function OperationsReports() {
	const [kind, setKind] = useState<OperationsReportQuery["kind"]>("schedule")
	const [applied, setApplied] = useState<OperationsReportQuery | null>(null)
	const locations = useLocationsQuery()
	const categories = useServiceCategoriesQuery()

	const report = useQuery({
		queryKey: ["operations-reports", applied],
		enabled: applied !== null,
		retry: false,
		queryFn: async () => {
			if (!applied) throw new Error("Choose a period and run the report.")
			return read<OperationsReport>(`/reports/operations?${queryString(applied)}`)
		},
	})

	const exportReport = useMutation({ mutationFn: download })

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
		<div className="space-y-6">
			<header>
				<h1 className="text-2xl font-semibold">Operations reports</h1>
				<p className="text-muted-foreground text-sm">
					Review schedule utilization, vaccinations, and documents issued.
				</p>
			</header>

			<form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={run}>
				<label className={label}>
					Report
					<select
						className={field}
						value={kind}
						onChange={event => {
							setKind(event.target.value as OperationsReportQuery["kind"])
						}}
					>
						<option value="schedule">Schedule utilization</option>
						<option value="vaccinations">Vaccinations</option>
						<option value="documents">Documents issued</option>
					</select>
				</label>
				<label className={label}>
					Period
					<select className={field} name="period" defaultValue="month">
						<option value="day">Day</option>
						<option value="week">Week</option>
						<option value="month">Month</option>
						<option value="year">Year</option>
					</select>
				</label>
				<label className={label}>
					Date in period (Manila)
					<input className={field} type="date" name="date" required />
				</label>
				<label className={label}>
					Location
					<select className={field} name="locationId">
						<option value="">All locations in scope</option>
						{locations.data?.map(location => (
							<option key={location.id} value={location.id}>
								{location.name}
							</option>
						))}
					</select>
				</label>
				<label className={label}>
					Service category
					<select className={field} name="serviceCategoryId">
						<option value="">All categories in scope</option>
						{categories.data?.map(category => (
							<option key={category.id} value={category.id}>
								{category.name}
							</option>
						))}
					</select>
				</label>
				{kind === "schedule" && (
					<label className={label}>
						Group schedules by
						<select className={field} name="groupBy">
							<option value="slot">Slot</option>
							<option value="day">Day</option>
						</select>
					</label>
				)}
				<div className="sm:col-span-2 lg:col-span-3">
					<Button type="submit" disabled={report.isFetching || exportReport.isPending}>
						Run report
					</Button>
				</div>
			</form>

			{report.isFetching && <p role="status">Loading report…</p>}
			{report.error && <p role="alert">{report.error.message}</p>}

			{report.data && applied && !report.error && (
				<section className="space-y-3">
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div>
							<h2 className="font-semibold">{report.data.title}</h2>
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
									disabled={exportReport.isPending || report.isFetching}
									onClick={() => exportReport.mutate({ ...applied, format })}
								>
									Export {text}
								</Button>
							))}
						</div>
					</div>
					{exportReport.error && <p role="alert">{exportReport.error.message}</p>}
					{report.data.rows.length === 0 ? (
						<p className="text-muted-foreground text-sm">No records match these filters.</p>
					) : (
						<div className="overflow-x-auto rounded-lg border">
							<table className="w-full text-left text-sm">
								<thead>
									<tr className="border-b">
										{report.data.columns.map(column => (
											<th key={column} scope="col" className="whitespace-nowrap p-3">
												{column}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{report.data.rows.map((row, index) => (
										<tr key={index} className="border-b last:border-b-0">
											{row.map((cell, column) => (
												<td key={column} className="whitespace-nowrap p-3">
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
			)}
		</div>
	)
}
