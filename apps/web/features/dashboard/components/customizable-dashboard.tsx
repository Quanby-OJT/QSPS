"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import type {
	DashboardComponentId,
	DashboardWidgetQuery,
	DashboardWidgetResponse,
} from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/core/components/ui/chart"
import { Empty, EmptyHeader, EmptyTitle } from "@/core/components/ui/empty"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"

import {
	DASHBOARD_REPORTS_KEY,
	getDashboardLayout,
	getDashboardWidgets,
	saveDashboardLayout,
} from "../api/dashboard-reports"
import { componentLabels, DashboardComponentEditor } from "./dashboard-component-editor"

const field = "border-input bg-background h-9 rounded-md border px-3 text-sm"
const number = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 1 })
const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const layoutLabels = {
	"personal": "Personal layout",
	"role": "Role default",
	"built-in": "Standard layout",
}

function formatValue(id: DashboardComponentId, value: number) {
	if (id === "collections") return pesos.format(value / 100)
	if (id === "no-show-rate") return `${number.format(value)}%`
	return number.format(value)
}

function WidgetCard({ widget }: { widget: DashboardWidgetResponse["widgets"][number] }) {
	const { component, points } = widget
	const title = componentLabels[component]

	return (
		<Card>
			<CardHeader>
				<CardTitle>{title}</CardTitle>
			</CardHeader>
			<CardContent>
				{points.length === 0 ? (
					<p className="text-muted-foreground text-sm">No data for this period.</p>
				) : (
					<>
						<ChartContainer
							config={{ value: { label: title, color: "var(--chart-1)" } }}
							className="h-52 w-full"
						>
							<BarChart data={points} accessibilityLayer>
								<CartesianGrid vertical={false} />
								<XAxis dataKey="label" tickLine={false} axisLine={false} />
								<YAxis tickFormatter={value => formatValue(component, Number(value))} />
								<ChartTooltip
									content={
										<ChartTooltipContent
											formatter={value => formatValue(component, Number(value))}
										/>
									}
								/>
								<Bar dataKey="value" fill="var(--color-value)" radius={4} />
							</BarChart>
						</ChartContainer>
						<details className="mt-2 text-sm">
							<summary className="cursor-pointer">View values</summary>
							<ul className="mt-2 divide-y">
								{points.map((point, index) => (
									<li key={`${point.label}-${index}`} className="flex justify-between gap-3 py-1.5">
										<span>{point.label}</span>
										<span>{formatValue(component, point.value)}</span>
									</li>
								))}
							</ul>
						</details>
					</>
				)}
				{component === "pending-approvals" && (
					<p className="text-muted-foreground mt-2 text-xs">
						Currently pending bookings and items created in this period.
					</p>
				)}
			</CardContent>
		</Card>
	)
}

export function CustomizableDashboard({ userKey }: { userKey: string }) {
	const hydrated = useHydrated()
	const queryClient = useQueryClient()
	const [period, setPeriod] = useState<DashboardWidgetQuery["period"]>("day")
	const [date, setDate] = useState(() =>
		new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
	)
	const [draft, setDraft] = useState<DashboardComponentId[] | null>(null)

	const layoutKey = [DASHBOARD_REPORTS_KEY, "layout", userKey] as const
	const layout = useQuery({
		queryKey: layoutKey,
		queryFn: getDashboardLayout,
		enabled: hydrated,
		retry: false,
	})
	const components = layout.data?.components ?? []
	const widgets = useQuery({
		queryKey: [DASHBOARD_REPORTS_KEY, "widgets", userKey, period, date, components],
		queryFn: () => getDashboardWidgets({ period, date, components }),
		enabled: hydrated && layout.isSuccess && date !== "" && components.length > 0,
		retry: false,
	})
	const save = useMutation({
		mutationFn: saveDashboardLayout,
		onSuccess: result => {
			queryClient.setQueryData(layoutKey, result)
			setDraft(null)
		},
	})

	if (!hydrated || layout.isPending) {
		return <Skeleton className="h-48 w-full" aria-label="Loading dashboard layout" />
	}

	const error = layout.error ?? widgets.error
	if (error instanceof ApiError && error.status === 403) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>You do not have access to dashboard reports</EmptyTitle>
				</EmptyHeader>
			</Empty>
		)
	}
	if (!layout.data) {
		return <p role="alert">{layout.error?.message ?? "Could not load the dashboard layout."}</p>
	}

	return (
		<section className="space-y-4" aria-label="Dashboard reports">
			<Card>
				<CardHeader>
					<CardTitle>Dashboard reports</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					<div className="flex flex-wrap items-end gap-3">
						<label className="flex flex-col gap-1 text-sm">
							Period
							<select
								className={field}
								value={period}
								onChange={event => setPeriod(event.target.value as DashboardWidgetQuery["period"])}
							>
								<option value="day">Day</option>
								<option value="week">Week</option>
								<option value="month">Month</option>
								<option value="year">Year</option>
							</select>
						</label>
						<label className="flex flex-col gap-1 text-sm">
							Date in period (Manila)
							<input
								type="date"
								className={field}
								value={date}
								onChange={event => setDate(event.target.value)}
							/>
						</label>
						{draft === null && (
							<Button
								type="button"
								variant="outline"
								onClick={() => {
									save.reset()
									setDraft([...components])
								}}
							>
								Customize dashboard
							</Button>
						)}
					</div>

					<p className="text-muted-foreground text-sm">{layoutLabels[layout.data.source]}</p>

					{draft !== null && (
						<>
							<DashboardComponentEditor
								components={draft}
								onChange={setDraft}
								disabled={save.isPending}
							/>
							{save.error && <p role="alert">{save.error.message}</p>}
							<div className="flex gap-2">
								<Button type="button" disabled={save.isPending} onClick={() => save.mutate(draft)}>
									Save layout
								</Button>
								<Button
									type="button"
									variant="outline"
									disabled={save.isPending}
									onClick={() => setDraft(null)}
								>
									Cancel
								</Button>
							</div>
						</>
					)}

					<Link href="/dashboard/applicants" className="text-primary text-sm underline">
						View applicants and collections breakdown
					</Link>
				</CardContent>
			</Card>

			{widgets.error && <p role="alert">{widgets.error.message}</p>}
			{components.length === 0 && <p>No components are selected.</p>}
			{components.length > 0 && date === "" && <p>Select a date to load the figures.</p>}
			{components.length > 0 && date && widgets.isPending && (
				<Skeleton className="h-48 w-full" aria-label="Loading dashboard figures" />
			)}
			{date && !widgets.error && widgets.data && (
				<div className="grid gap-4 md:grid-cols-2">
					{widgets.data.widgets.map(widget => (
						<WidgetCard key={widget.component} widget={widget} />
					))}
				</div>
			)}
		</section>
	)
}
