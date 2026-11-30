"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import type {
	StaffActivityDetail,
	StaffActivityExportQuery,
	StaffActivityFilters,
	StaffActivitySummary,
} from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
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
		const error = (await response.json().catch(() => null)) as { message?: string } | null
		throw new Error(
			response.status === 403
				? "You do not have permission to view staff activity."
				: (error?.message ?? "The staff activity request failed.")
		)
	}
	return response.json() as Promise<T>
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
	link.click()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function StaffActivity() {
	const locations = useLocationsQuery()
	const categories = useServiceCategoriesQuery()
	const [filters, setFilters] = useState<StaffActivityFilters | null>(null)
	const [staffId, setStaffId] = useState<string | null>(null)
	const [before, setBefore] = useState<number | null>(null)

	const summary = useQuery({
		queryKey: ["staff-activity", filters],
		enabled: filters !== null,
		retry: false,
		queryFn: () => {
			if (!filters) throw new Error("Choose a reporting period.")
			return read<StaffActivitySummary>(`${PATH}?${paramsFor(filters)}`)
		},
	})

	const detail = useQuery({
		queryKey: ["staff-activity-detail", filters, staffId, before],
		enabled: filters !== null && staffId !== null,
		retry: false,
		queryFn: () => {
			if (!filters || !staffId) throw new Error("Choose a staff member.")
			const params = paramsFor(filters)
			params.set("staffId", staffId)
			if (before !== null) params.set("before", String(before))
			return read<StaffActivityDetail>(`${PATH}/detail?${params}`)
		},
	})

	const exportReport = useMutation({ mutationFn: download })
	const selected = summary.data?.rows.find(row => row.staffId === staffId)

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
		<div className="space-y-6">
			<h1 className="text-2xl font-semibold">Staff activity</h1>

			<form onSubmit={run} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<label className="flex flex-col gap-1.5 text-sm">
					Period
					<select name="period" defaultValue="month" className={field}>
						<option value="day">Day</option>
						<option value="week">Week</option>
						<option value="month">Month</option>
						<option value="year">Year</option>
					</select>
				</label>
				<label className="flex flex-col gap-1.5 text-sm">
					Date in period (Manila)
					<input className={field} name="date" type="date" required />
				</label>
				<label className="flex flex-col gap-1.5 text-sm">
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
				<label className="flex flex-col gap-1.5 text-sm">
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
				<div className="sm:col-span-2 lg:col-span-4">
					<Button type="submit" disabled={summary.isFetching}>
						Run report
					</Button>
				</div>
			</form>

			{summary.isFetching && <p role="status">Loading staff activity…</p>}
			{summary.error && <p role="alert">{summary.error.message}</p>}

			{summary.data && filters && !summary.error && (
				<section className="space-y-3" aria-label="Staff activity summary">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<p className="text-sm">
							{filters.period} of {filters.date} (Manila)
						</p>
						<div className="flex flex-wrap gap-2">
							{formats.map(([format, name]) => (
								<Button
									key={format}
									type="button"
									variant="outline"
									disabled={exportReport.isPending || summary.isFetching}
									onClick={() => exportReport.mutate({ ...filters, format })}
								>
									Export {name}
								</Button>
							))}
						</div>
					</div>
					{exportReport.error && <p role="alert">{exportReport.error.message}</p>}
					{summary.data.rows.length === 0 ? (
						<p>No staff match these filters.</p>
					) : (
						<div className="overflow-x-auto rounded-lg border">
							<table className="w-full whitespace-nowrap text-left text-sm">
								<thead>
									<tr className="border-b">
										{[
											"Staff member",
											"Check-ins",
											"Cleared",
											"Returned",
											"Rejected",
											"Documents issued",
											"Walk-ins",
											"Payments",
											"Collected",
										].map(label => (
											<th key={label} scope="col" className="p-3">
												{label}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{summary.data.rows.map(row => (
										<tr key={row.staffId} className="border-b last:border-b-0">
											<td className="p-3">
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
												<td key={index} className="p-3">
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

			{selected && !summary.error && (
				<section className="space-y-3" aria-label="Staff activity detail">
					<h2 className="font-semibold">{selected.staffName} activity</h2>
					{detail.isFetching && <p role="status">Loading actions…</p>}
					{detail.error && <p role="alert">{detail.error.message}</p>}
					{detail.data && !detail.error && (
						<>
							{detail.data.rows.length === 0 ? (
								<p>No actions match this period.</p>
							) : (
								<ul className="divide-y rounded-lg border">
									{detail.data.rows.map(row => (
										<li key={row.auditId} className="flex flex-wrap gap-x-4 gap-y-1 p-3 text-sm">
											<span>{actionNames[row.action] ?? row.action}</span>
											<time dateTime={row.at}>{manilaTime.format(new Date(row.at))}</time>
											<span>{row.referenceNumber}</span>
										</li>
									))}
								</ul>
							)}
							<div className="flex gap-2">
								{before !== null && (
									<Button variant="outline" onClick={() => setBefore(null)}>
										Newest actions
									</Button>
								)}
								{detail.data.nextBefore !== null && (
									<Button variant="outline" onClick={() => setBefore(detail.data.nextBefore)}>
										Older actions
									</Button>
								)}
							</div>
						</>
					)}
				</section>
			)}
		</div>
	)
}
