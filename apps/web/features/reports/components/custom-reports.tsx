"use client"

import { useState, type FormEvent } from "react"
import { File01Icon } from "@hugeicons/core-free-icons"
import { useMutation, useQuery } from "@tanstack/react-query"

import type {
	CustomReportCatalog,
	CustomReportDefinition,
	CustomReportExport,
	CustomReportField,
	CustomReportPreview,
	CustomReportResult,
	CustomReportRun,
	CustomReportSave,
	CustomReportSummary,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Button } from "@/core/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/core/components/ui/empty"
import { Skeleton } from "@/core/components/ui/skeleton"
import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const root = "custom-reports"
const base = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}/reports/custom`
const control = "border-input bg-background min-h-9 rounded-md border px-3 py-1.5 text-sm"
const panel = "bg-card space-y-4 rounded-xl border p-4"
const formats = [
	["csv", "CSV"],
	["xlsx", "Excel"],
	["pdf", "PDF"],
] as const
type Filter = CustomReportDefinition["filters"][number]
type Run =
	| { path: "/preview"; input: CustomReportPreview }
	| { path: "/run"; input: CustomReportRun }

async function request<T>(path: string, signal?: AbortSignal, payload?: object): Promise<T> {
	const response = await fetch(base + path, {
		credentials: "include",
		cache: "no-store",
		signal,
		...(payload
			? {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				}
			: {}),
	})
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as {
			message?: string
			data?: { issues?: Array<{ message: string }> }
		} | null
		throw new ApiError(
			response.status,
			body?.data?.issues?.[0]?.message ?? body?.message ?? `Request failed (${response.status}).`
		)
	}
	return response.json() as Promise<T>
}

async function download(input: CustomReportExport) {
	const file = await request<{ fileName: string; mimeType: string; contentBase64: string }>(
		"/export",
		undefined,
		input
	)
	const bytes = Uint8Array.from(atob(file.contentBase64), char => char.charCodeAt(0))
	const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }))
	const link = document.createElement("a")
	link.href = url
	link.download = file.fileName
	document.body.append(link)
	link.click()
	link.remove()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ErrorNotice({ error }: { error: Error | null }) {
	return (
		error && (
			<p role="alert" className="text-destructive text-sm">
				{error.message}
			</p>
		)
	)
}

function Filters({
	filters,
	fields,
	onChange,
}: {
	filters: Filter[]
	fields: CustomReportField[]
	onChange: (filters: Filter[]) => void
}) {
	function edit(index: number, values: Partial<Filter>) {
		onChange(filters.map((filter, i) => (i === index ? { ...filter, ...values } : filter)))
	}
	return (
		<fieldset className="space-y-2">
			<legend className="mb-2 font-medium">Filters</legend>
			{filters.map((filter, i) => {
				const kind = fields.find(field => field.key === filter.field)?.kind
				return (
					<div key={i} className="flex flex-wrap gap-2">
						<select
							className={control}
							aria-label={`Filter ${i + 1} field`}
							value={filter.field}
							onChange={event =>
								edit(i, { field: event.target.value, operator: "equals", value: "" })
							}
						>
							{fields.map(field => (
								<option key={field.key} value={field.key}>
									{field.label}
								</option>
							))}
						</select>
						<select
							className={control}
							aria-label={`Filter ${i + 1} operator`}
							value={filter.operator}
							onChange={event => edit(i, { operator: event.target.value as Filter["operator"] })}
						>
							<option value="equals">Equals</option>
							{kind === "text" && <option value="contains">Contains</option>}
							{(kind === "number" || kind === "date") && (
								<>
									<option value="atLeast">At least</option>
									<option value="atMost">At most</option>
								</>
							)}
						</select>
						{kind === "boolean" ? (
							<select
								className={control}
								aria-label={`Filter ${i + 1} value`}
								value={filter.value}
								onChange={event => edit(i, { value: event.target.value })}
							>
								<option value="">Choose value</option>
								<option value="true">Yes</option>
								<option value="false">No</option>
							</select>
						) : (
							<input
								aria-label={`Filter ${i + 1} value`}
								className={control}
								type={kind === "date" ? "date" : kind === "number" ? "number" : "text"}
								step="any"
								maxLength={200}
								value={filter.value}
								onChange={event => edit(i, { value: event.target.value })}
							/>
						)}
						<Button
							type="button"
							variant="outline"
							onClick={() => onChange(filters.filter((_, index) => index !== i))}
						>
							Remove filter
						</Button>
					</div>
				)
			})}
			<Button
				type="button"
				variant="outline"
				disabled={filters.length >= 10 || !fields.length}
				onClick={() => {
					const field = fields[0]
					if (field) onChange([...filters, { field: field.key, operator: "equals", value: "" }])
				}}
			>
				Add filter
			</Button>
		</fieldset>
	)
}

export function CustomReports() {
	const [dateFrom, setFrom] = useState("")
	const [dateTo, setTo] = useState("")
	const [categoryId, setCategoryId] = useState(0)
	const [reportId, setReportId] = useState(0)
	const [columns, setColumns] = useState<string[]>([])
	const [filters, setFilters] = useState<Filter[]>([])
	const [group, setGroup] = useState("")
	const [count, setCount] = useState(false)
	const [sum, setSum] = useState("")
	const [name, setName] = useState("")
	const [roleId, setRoleId] = useState("")
	const [applied, setApplied] = useState<Run | null>(null)

	const catalog = useQuery({
		queryKey: [root, "catalog"],
		retry: false,
		gcTime: 0,
		queryFn: ({ signal }) => request<CustomReportCatalog>("/catalog", signal),
	})
	const list = useQuery({
		queryKey: [root, "list"],
		enabled: catalog.isSuccess,
		retry: false,
		gcTime: 0,
		queryFn: ({ signal }) => request<CustomReportSummary[]>("", signal),
	})
	const fieldQuery = useQuery({
		queryKey: [root, "fields", categoryId],
		enabled: catalog.isSuccess && categoryId > 0,
		retry: false,
		gcTime: 0,
		queryFn: ({ signal }) =>
			request<CustomReportField[]>(`/fields?categoryId=${categoryId}`, signal),
	})
	const result = useQuery({
		queryKey: [root, "result", applied],
		enabled: applied !== null,
		retry: false,
		gcTime: 0,
		queryFn: ({ signal }) => {
			if (!applied) throw new Error("Choose a report.")
			return request<CustomReportResult>(applied.path, signal, applied.input)
		},
	})
	const saved = useMutation({
		mutationFn: (input: CustomReportSave) => request<CustomReportSummary>("", undefined, input),
		onSuccess: row => {
			setReportId(row.id)
			void list.refetch()
		},
	})
	const exported = useMutation({ mutationFn: download })
	const fields = fieldQuery.data ?? []
	const validPeriod = Boolean(dateFrom && dateTo && dateFrom <= dateTo)
	const definition: CustomReportDefinition = {
		columns: group ? [group] : columns,
		filters,
		groupBy: group ? [group] : [],
		measures: [
			...(count ? [{ operation: "count" as const }] : []),
			...(sum ? [{ operation: "sum" as const, field: sum }] : []),
		],
	}
	const validDraft =
		categoryId > 0 &&
		definition.columns.length > 0 &&
		filters.every(filter => filter.value.trim()) &&
		(!group || definition.measures.length > 0)
	const forbidden = [catalog.error, list.error, fieldQuery.error, result.error].some(
		error => error instanceof ApiError && error.status === 403
	)

	function run(next: Run) {
		exported.reset()
		if (JSON.stringify(applied) === JSON.stringify(next)) void result.refetch()
		else setApplied(next)
	}

	function preview(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (validDraft && validPeriod)
			run({ path: "/preview", input: { dateFrom, dateTo, categoryId, definition, page: 1 } })
	}

	function changeCategory(id: number) {
		setCategoryId(id)
		setColumns([])
		setFilters([])
		setGroup("")
		setSum("")
		setCount(false)
		saved.reset()
	}

	function changePage(delta: number) {
		if (applied?.path === "/run")
			run({ path: "/run", input: { ...applied.input, page: applied.input.page + delta } })
		if (applied?.path === "/preview")
			run({ path: "/preview", input: { ...applied.input, page: applied.input.page + delta } })
	}

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				title="Custom reports"
				icon={File01Icon}
				description="Build, save, and run reports within your reporting scope."
			/>
			{forbidden ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>You do not have access to custom reports</EmptyTitle>
						<EmptyDescription>
							Ask an administrator if you need access. This attempt has been recorded.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : catalog.isPending ? (
				<Skeleton className="h-32 w-full" aria-label="Loading custom reports" />
			) : catalog.isError ? (
				<ErrorNotice error={catalog.error} />
			) : (
				<>
					<section className={panel} aria-labelledby="report-period">
						<h2 id="report-period" className="text-lg font-bold">
							Reporting period
						</h2>
						<div className="flex flex-wrap gap-3">
							<label className="flex flex-col gap-1">
								Start date (Manila)
								<input
									className={control}
									type="date"
									min="1900-01-01"
									max="9998-12-31"
									value={dateFrom}
									onChange={event => setFrom(event.target.value)}
								/>
							</label>
							<label className="flex flex-col gap-1">
								End date (Manila)
								<input
									className={control}
									type="date"
									min="1900-01-01"
									max="9998-12-31"
									value={dateTo}
									onChange={event => setTo(event.target.value)}
								/>
							</label>
						</div>
						{dateFrom && dateTo && !validPeriod && (
							<p role="alert" className="text-destructive text-sm">
								End date must be on or after the start date.
							</p>
						)}
					</section>
					<section className={panel} aria-labelledby="saved-reports">
						<h2 id="saved-reports" className="text-lg font-bold">
							Saved reports
						</h2>
						<div className="flex flex-wrap items-end gap-3">
							<label className="flex flex-col gap-1">
								Report
								<select
									className={control}
									value={reportId}
									onChange={event => setReportId(Number(event.target.value))}
								>
									<option value={0}>Choose a report</option>
									{list.data?.map(row => (
										<option key={row.id} value={row.id}>
											{row.name} (
											{
												catalog.data.categories.find(category => category.id === row.categoryId)
													?.name
											}
											){row.sharedRoleName ? ` / ${row.sharedRoleName}` : ""}
										</option>
									))}
								</select>
							</label>
							<Button
								disabled={!validPeriod || !reportId || result.isFetching}
								onClick={() =>
									run({ path: "/run", input: { dateFrom, dateTo, reportId, page: 1 } })
								}
							>
								Run saved report
							</Button>
						</div>
						<ErrorNotice error={list.error} />
					</section>
					<form className={panel} onSubmit={preview} aria-labelledby="report-builder">
						<h2 id="report-builder" className="text-lg font-bold">
							Report builder
						</h2>
						<label className="flex flex-col items-start gap-1">
							Service category
							<select
								className={control}
								value={categoryId}
								onChange={event => changeCategory(Number(event.target.value))}
							>
								<option value={0}>Choose a service category</option>
								{catalog.data.categories.map(category => (
									<option key={category.id} value={category.id}>
										{category.name}
									</option>
								))}
							</select>
						</label>
						<ErrorNotice error={fieldQuery.error} />
						{categoryId > 0 && fieldQuery.isPending && <Skeleton className="h-24 w-full" />}
						{fields.length > 0 && (
							<>
								<fieldset>
									<legend className="mb-2 font-medium">Columns ({columns.length}/10)</legend>
									<div className="grid gap-3 lg:grid-cols-2">
										{[...new Set(fields.map(field => field.source))].map(source => (
											<fieldset
												key={source}
												className="max-h-44 space-y-1 overflow-auto rounded-md border p-2"
											>
												<legend className="px-1 text-sm font-medium">{source}</legend>
												{fields
													.filter(field => field.source === source)
													.map(field => (
														<label key={field.key} className="flex items-start gap-2 text-sm">
															<input
																type="checkbox"
																checked={columns.includes(field.key)}
																disabled={columns.length >= 10 && !columns.includes(field.key)}
																onChange={event => {
																	setColumns(
																		event.target.checked
																			? [...columns, field.key]
																			: columns.filter(key => key !== field.key)
																	)
																	if (!event.target.checked && group === field.key) setGroup("")
																}}
															/>
															{field.label}
														</label>
													))}
											</fieldset>
										))}
									</div>
								</fieldset>
								<Filters filters={filters} fields={fields} onChange={setFilters} />
								<fieldset className="space-y-2">
									<legend className="mb-2 font-medium">Grouping and measures</legend>
									<p className="text-muted-foreground text-sm">
										Grouped results show the grouping field and selected measures. Measures without
										a group show overall totals.
									</p>
									<div className="flex flex-wrap items-end gap-3">
										<label className="flex flex-col gap-1">
											Group by
											<select
												className={control}
												value={group}
												onChange={event => setGroup(event.target.value)}
											>
												<option value="">No grouping</option>
												{fields
													.filter(field => field.groupable && columns.includes(field.key))
													.map(field => (
														<option key={field.key} value={field.key}>
															{field.label}
														</option>
													))}
											</select>
										</label>
										<label className="flex flex-col gap-1">
											Sum
											<select
												className={control}
												value={sum}
												onChange={event => setSum(event.target.value)}
											>
												<option value="">No sum</option>
												{fields
													.filter(field => field.kind === "number")
													.map(field => (
														<option key={field.key} value={field.key}>
															{field.label}
														</option>
													))}
											</select>
										</label>
										<label className="flex items-center gap-2 py-2">
											<input
												type="checkbox"
												checked={count}
												onChange={event => setCount(event.target.checked)}
											/>
											Count booking items
										</label>
									</div>
								</fieldset>
								<Button type="submit" disabled={!validPeriod || !validDraft || result.isFetching}>
									Preview report
								</Button>
								<div className="flex flex-wrap items-end gap-3 border-t pt-4">
									<label className="flex flex-col gap-1">
										Report name
										<input
											className={control}
											maxLength={100}
											value={name}
											onChange={event => setName(event.target.value)}
										/>
									</label>
									<label className="flex flex-col gap-1">
										Share with role
										<select
											className={control}
											value={roleId}
											onChange={event => setRoleId(event.target.value)}
										>
											<option value="">Private</option>
											{catalog.data.roles.map(role => (
												<option key={role.id} value={role.id}>
													{role.name}
												</option>
											))}
										</select>
									</label>
									<Button
										type="button"
										variant="outline"
										disabled={!validDraft || !name.trim() || saved.isPending}
										onClick={() =>
											saved.mutate({
												name,
												categoryId,
												sharedRoleId: roleId ? Number(roleId) : null,
												definition,
											})
										}
									>
										Save definition
									</Button>
								</div>
								{saved.isSuccess && (
									<p role="status" className="text-sm">
										Report definition saved.
									</p>
								)}
								<ErrorNotice error={saved.error} />
							</>
						)}
					</form>
					{result.isFetching && <Skeleton className="h-28 w-full" aria-label="Loading report" />}
					<ErrorNotice error={result.error} />
					{applied && result.data && !result.isError && (
						<section className={panel} aria-labelledby="report-results">
							<div className="flex flex-wrap justify-between gap-2">
								<h2 id="report-results" className="text-lg font-bold">
									{applied.path === "/preview" ? "Preview" : "Report results"}
								</h2>
								{applied.path === "/run" && (
									<div className="flex gap-2">
										{formats.map(([format, label]) => (
											<Button
												key={format}
												size="sm"
												variant="outline"
												disabled={exported.isPending}
												onClick={() =>
													exported.mutate({
														reportId: applied.input.reportId,
														dateFrom: applied.input.dateFrom,
														dateTo: applied.input.dateTo,
														format,
													})
												}
											>
												Export {label}
											</Button>
										))}
									</div>
								)}
							</div>
							<p className="text-muted-foreground text-sm">
								{applied.input.dateFrom} to {applied.input.dateTo} (Manila)
							</p>
							<ErrorNotice error={exported.error} />
							{result.data.rows.length ? (
								<div className="overflow-x-auto rounded-lg border">
									<table className="w-full text-sm" aria-label="Custom report results">
										<thead className="bg-muted/50">
											<tr>
												{result.data.columns.map((label, i) => (
													<th key={i} scope="col" className="px-3 py-2 text-left">
														{label}
													</th>
												))}
											</tr>
										</thead>
										<tbody>
											{result.data.rows.map((row, i) => (
												<tr key={i} className="border-t">
													{row.map((value, j) => (
														<td key={j} className="wrap-break-word min-w-24 px-3 py-2 align-top">
															{value === null ? "-" : String(value)}
														</td>
													))}
												</tr>
											))}
										</tbody>
									</table>
								</div>
							) : (
								<p className="text-muted-foreground text-sm">No matching booking items.</p>
							)}
							<div className="flex items-center justify-end gap-2">
								<Button
									variant="outline"
									size="sm"
									disabled={applied.input.page <= 1 || result.isFetching}
									onClick={() => changePage(-1)}
								>
									Previous
								</Button>
								<span className="text-sm">Page {result.data.page}</span>
								<Button
									variant="outline"
									size="sm"
									disabled={!result.data.hasMore || result.isFetching}
									onClick={() => changePage(1)}
								>
									Next
								</Button>
							</div>
						</section>
					)}
				</>
			)}
		</section>
	)
}
