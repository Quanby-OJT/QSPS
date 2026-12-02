"use client"

import { useState, type FormEvent, type ReactNode } from "react"
import { CheckmarkCircle02Icon, Ticket01Icon } from "@hugeicons/core-free-icons"
import { toast } from "sonner"

import type {
	CollectionReportDetail,
	CollectionReportStatus,
	CollectionReportSummary,
	CollectionTotals,
	OpenCollectionDay,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import {
	downloadCollectionReport,
	openDepositSlip,
	uploadDepositSlip,
	useCloseDayMutation,
	useCollectionOverviewQuery,
	useCollectionReportQuery,
	useMyOpenDaysQuery,
	useMyReportsQuery,
	useRecordDepositMutation,
	useVerifyReportMutation,
	type CollectionsMode,
} from "@/features/payments/api/collection-reports.hooks"
import { TENDER_LABELS } from "@/features/payments/lib/cashier"
import { feeInPesos, parseFeeCentavos } from "@/features/services/lib/fee"

function pesos(centavos: number): string {
	return `₱${Number(feeInPesos(centavos)).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

const DATE_TIME = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

const BUSINESS_DATE = new Intl.DateTimeFormat("en-PH", {
	timeZone: "UTC",
	weekday: "short",
	year: "numeric",
	month: "short",
	day: "numeric",
})

/** "2026-12-01" → "Tue, Dec 1, 2026" (the date itself, not shifted by time zone). */
function businessDate(value: string): string {
	return BUSINESS_DATE.format(new Date(`${value}T00:00:00Z`))
}

/** Today's date in Manila, YYYY-MM-DD. */
function manilaToday(): string {
	return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date())
}

const STATUS_LABELS: Record<CollectionReportStatus, string> = {
	closed: "Closed, awaiting verification",
	verified: "Verified",
}

const FILTERS: readonly (CollectionReportStatus | "all")[] = ["closed", "verified", "all"]

const SLIP_TYPES = "image/jpeg,image/png,application/pdf"

function errorMessage(caught: unknown, permission: string): string {
	if (caught instanceof ApiError && caught.status === 403) {
		return caught.message && caught.message !== "Forbidden"
			? caught.message
			: `This needs the ${permission} permission. This attempt has been recorded.`
	}
	return caught instanceof Error ? caught.message : "Something went wrong"
}

function TotalsList({ totals }: { totals: CollectionTotals }) {
	return (
		<dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-5">
			<div>
				<dt className="text-muted-foreground">Receipts</dt>
				<dd className="font-semibold">{totals.receiptCount}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground">Cash</dt>
				<dd>{pesos(totals.cashCentavos)}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground">Card</dt>
				<dd>{pesos(totals.cardCentavos)}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground">Check</dt>
				<dd>{pesos(totals.checkCentavos)}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground">Total collected</dt>
				<dd className="font-semibold">{pesos(totals.totalCentavos)}</dd>
			</div>
		</dl>
	)
}

function FilterButtons({
	filter,
	onChange,
}: {
	filter: CollectionReportStatus | "all"
	onChange: (value: CollectionReportStatus | "all") => void
}) {
	return (
		<div className="flex flex-wrap gap-2" role="group" aria-label="Show reports">
			{FILTERS.map(value => (
				<Button
					key={value}
					type="button"
					size="sm"
					variant={filter === value ? "default" : "outline"}
					aria-pressed={filter === value}
					onClick={() => onChange(value)}
				>
					{value === "all" ? "All" : value === "closed" ? "Awaiting verification" : "Verified"}
				</Button>
			))}
		</div>
	)
}

function OpenDayCard({
	day,
	showCollector,
	action,
}: {
	day: OpenCollectionDay
	showCollector: boolean
	action?: ReactNode
}) {
	return (
		<li className="bg-card flex flex-col gap-4 rounded-xl border p-4 sm:p-6">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex flex-col gap-1">
					<span className="text-base font-semibold">{businessDate(day.businessDate)}</span>
					<span className="text-muted-foreground text-sm">
						{showCollector ? `${day.collectorName} · ` : ""}
						{day.locationName}
					</span>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{day.overdue ? <Badge variant="destructive">Overdue</Badge> : null}
					<Badge variant="outline">Not closed</Badge>
				</div>
			</div>
			<TotalsList totals={day} />
			{action}
		</li>
	)
}

function ReportCard({
	report,
	showCollector,
	selected,
	onSelect,
	children,
}: {
	report: CollectionReportSummary
	showCollector: boolean
	selected: boolean
	onSelect: () => void
	children?: ReactNode
}) {
	return (
		<li className="bg-card flex flex-col gap-3 rounded-xl border p-4 sm:p-6">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex flex-col gap-1">
					<span className="text-base font-semibold">
						RCD-{report.id} · {businessDate(report.businessDate)}
					</span>
					<span className="text-muted-foreground text-sm">
						{showCollector ? `${report.collectorName} · ` : ""}
						{report.locationName}
					</span>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant={report.status === "verified" ? "default" : "outline"}>
						{STATUS_LABELS[report.status]}
					</Badge>
					{report.undepositedCentavos > 0 ? (
						<Badge variant="secondary">Undeposited {pesos(report.undepositedCentavos)}</Badge>
					) : null}
				</div>
			</div>
			<dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
				<div>
					<dt className="text-muted-foreground">Collected</dt>
					<dd className="font-semibold">
						{pesos(report.totalCentavos)} · {report.receiptCount} receipt
						{report.receiptCount === 1 ? "" : "s"}
					</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Deposited</dt>
					<dd>{pesos(report.depositedCentavos)}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Closed</dt>
					<dd>{DATE_TIME.format(report.closedAt)}</dd>
				</div>
			</dl>
			<div>
				<Button
					type="button"
					size="sm"
					variant={selected ? "default" : "outline"}
					aria-expanded={selected}
					onClick={onSelect}
				>
					{selected ? "Hide details" : "View details"}
				</Button>
			</div>
			{children}
		</li>
	)
}

function ReportDetail({
	mode,
	id,
	canVerify,
}: {
	mode: CollectionsMode
	id: number
	canVerify: boolean
}) {
	const query = useCollectionReportQuery(mode, id)
	const [error, setError] = useState<string | null>(null)
	const permission = mode === "mine" ? "payments.onsite:collect" : "payments.deposits:verify"

	async function download(format: "pdf" | "xlsx") {
		setError(null)
		try {
			await downloadCollectionReport(mode, id, format)
		} catch (caught) {
			setError(errorMessage(caught, permission))
		}
	}

	async function viewSlip(depositId: number) {
		setError(null)
		try {
			await openDepositSlip(mode, id, depositId)
		} catch (caught) {
			setError(errorMessage(caught, permission))
		}
	}

	if (query.isPending) {
		return (
			<p className="text-muted-foreground text-sm" role="status">
				Loading report…
			</p>
		)
	}
	if (query.isError) {
		return (
			<p role="alert" className="text-sm">
				{errorMessage(query.error, permission)}
			</p>
		)
	}
	const report = query.data

	return (
		<section
			className="bg-card flex flex-col gap-5 rounded-xl border p-4 sm:p-6"
			aria-label={`Report RCD-${report.id}`}
		>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex flex-col gap-1">
					<h2 className="text-base font-semibold">
						Report of Collections and Deposits · RCD-{report.id}
					</h2>
					<span className="text-muted-foreground text-sm">
						{report.collectorName} · {report.locationName} · {businessDate(report.businessDate)}
					</span>
					{report.verifiedAt ? (
						<span className="text-muted-foreground text-sm">
							Verified {DATE_TIME.format(report.verifiedAt)} by {report.verifiedByName ?? "—"}
						</span>
					) : null}
				</div>
				<div className="flex flex-wrap gap-2">
					<Button type="button" size="sm" variant="outline" onClick={() => void download("pdf")}>
						Download PDF
					</Button>
					<Button type="button" size="sm" variant="outline" onClick={() => void download("xlsx")}>
						Download Excel
					</Button>
				</div>
			</div>

			<TotalsList totals={report} />

			<div className="overflow-x-auto">
				<Table aria-label="Receipts in sequence">
					<TableHeader>
						<TableRow>
							<TableHead>No.</TableHead>
							<TableHead>Receipt No.</TableHead>
							<TableHead>Date and time</TableHead>
							<TableHead>Payor</TableHead>
							<TableHead>Reference No.</TableHead>
							<TableHead>Tender</TableHead>
							<TableHead className="text-right">Amount</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{report.receipts.map((receipt, index) => (
							<TableRow key={receipt.paymentId}>
								<TableCell>{index + 1}</TableCell>
								<TableCell className="font-mono">{receipt.receiptNumber}</TableCell>
								<TableCell>{DATE_TIME.format(receipt.issuedAt)}</TableCell>
								<TableCell>{receipt.clientName}</TableCell>
								<TableCell className="font-mono">{receipt.referenceNumber}</TableCell>
								<TableCell>
									{TENDER_LABELS[receipt.tenderType]}
									{receipt.paymentStatus === "refunded" ? " (later refunded)" : ""}
								</TableCell>
								<TableCell className="text-right">{pesos(receipt.amountCentavos)}</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>

			<div className="flex flex-col gap-2">
				<h3 className="text-sm font-semibold">Deposits</h3>
				{report.deposits.length === 0 ? (
					<p className="text-muted-foreground text-sm">No deposits recorded yet.</p>
				) : (
					<ul className="flex flex-col gap-2" aria-label="Deposits">
						{report.deposits.map(deposit => (
							<li
								key={deposit.id}
								className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
							>
								<span>
									<span className="font-semibold">{pesos(deposit.amountCentavos)}</span> ·{" "}
									{deposit.bank} · {businessDate(deposit.depositedOn)} · Ref.{" "}
									<span className="font-mono">{deposit.reference}</span>
									<span className="text-muted-foreground">
										{" "}
										· recorded by {deposit.recordedByName}
									</span>
								</span>
								<Button
									type="button"
									size="sm"
									variant="outline"
									onClick={() => void viewSlip(deposit.id)}
								>
									View slip
								</Button>
							</li>
						))}
					</ul>
				)}
				<dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
					<div>
						<dt className="text-muted-foreground">Total deposits</dt>
						<dd className="font-semibold">{pesos(report.depositedCentavos)}</dd>
					</div>
					<div>
						<dt className="text-muted-foreground">Undeposited balance</dt>
						<dd className="font-semibold">{pesos(report.undepositedCentavos)}</dd>
					</div>
				</dl>
			</div>

			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}

			{mode === "mine" && report.status === "closed" ? <DepositForm report={report} /> : null}
			{mode === "supervisor" && canVerify ? <VerifyPanel report={report} /> : null}
		</section>
	)
}

function DepositForm({ report }: { report: CollectionReportDetail }) {
	const record = useRecordDepositMutation()
	const [bank, setBank] = useState("")
	const [depositedOn, setDepositedOn] = useState(manilaToday)
	const [reference, setReference] = useState("")
	const [amount, setAmount] = useState(() =>
		report.undepositedCentavos > 0 ? feeInPesos(report.undepositedCentavos) : ""
	)
	const [slip, setSlip] = useState<File | null>(null)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string | null>(null)

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setError(null)
		const amountCentavos = parseFeeCentavos(amount)
		if (amountCentavos === null || amountCentavos === 0) {
			setError("Enter the amount deposited, e.g. 1500.00")
			return
		}
		if (!slip) {
			setError("Attach the photo or scan of the deposit slip")
			return
		}
		const form = event.currentTarget
		setBusy(true)
		try {
			const { slipKey } = await uploadDepositSlip(slip)
			await record.mutateAsync({
				id: report.id,
				bank,
				depositedOn,
				reference,
				amountCentavos,
				slipKey,
			})
			toast.success(`Deposit of ${pesos(amountCentavos)} recorded on RCD-${report.id}`)
			setBank("")
			setReference("")
			setAmount("")
			setSlip(null)
			form.reset()
		} catch (caught) {
			setError(errorMessage(caught, "payments.onsite:collect"))
		} finally {
			setBusy(false)
		}
	}

	return (
		<form
			onSubmit={submit}
			className="flex flex-col gap-4 border-t pt-4"
			aria-label="Record a deposit"
		>
			<h3 className="text-sm font-semibold">Record a deposit</h3>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-2">
					<Label htmlFor={`deposit-bank-${report.id}`}>Bank</Label>
					<Input
						id={`deposit-bank-${report.id}`}
						value={bank}
						onChange={event => setBank(event.target.value)}
						maxLength={100}
						placeholder="Landbank"
						autoComplete="off"
					/>
				</div>
				<div className="flex flex-col gap-2">
					<Label htmlFor={`deposit-date-${report.id}`}>Date deposited</Label>
					<Input
						id={`deposit-date-${report.id}`}
						type="date"
						value={depositedOn}
						min={report.businessDate}
						max={manilaToday()}
						onChange={event => setDepositedOn(event.target.value)}
					/>
				</div>
				<div className="flex flex-col gap-2">
					<Label htmlFor={`deposit-reference-${report.id}`}>Reference on the slip</Label>
					<Input
						id={`deposit-reference-${report.id}`}
						value={reference}
						onChange={event => setReference(event.target.value)}
						maxLength={100}
						autoComplete="off"
					/>
				</div>
				<div className="flex flex-col gap-2">
					<Label htmlFor={`deposit-amount-${report.id}`}>Amount (PHP)</Label>
					<Input
						id={`deposit-amount-${report.id}`}
						inputMode="decimal"
						value={amount}
						onChange={event => setAmount(event.target.value)}
						autoComplete="off"
					/>
				</div>
				<div className="flex flex-col gap-2 sm:col-span-2">
					<Label htmlFor={`deposit-slip-${report.id}`}>
						Photo or scan of the deposit slip (JPG, PNG or PDF, up to 5 MB)
					</Label>
					<Input
						id={`deposit-slip-${report.id}`}
						type="file"
						accept={SLIP_TYPES}
						onChange={event => setSlip(event.target.files?.[0] ?? null)}
					/>
				</div>
			</div>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<div>
				<Button type="submit" disabled={busy}>
					{busy ? "Recording…" : "Record deposit"}
				</Button>
			</div>
		</form>
	)
}

function VerifyPanel({ report }: { report: CollectionReportDetail }) {
	const verify = useVerifyReportMutation()
	const [error, setError] = useState<string | null>(null)

	if (report.status === "verified") return null
	if (report.collectedByYou) {
		return (
			<p className="text-muted-foreground border-t pt-4 text-sm">
				You collected this day, so someone else must verify it.
			</p>
		)
	}

	async function send() {
		setError(null)
		try {
			await verify.mutateAsync(report.id)
			toast.success(`RCD-${report.id} verified`)
		} catch (caught) {
			setError(errorMessage(caught, "payments.deposits:verify"))
		}
	}

	return (
		<div className="flex flex-col gap-3 border-t pt-4">
			{report.deposits.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No deposit has been recorded yet, so this report cannot be verified.
				</p>
			) : report.undepositedCentavos !== 0 ? (
				<p className="text-sm">
					The deposits differ from the collections by {pesos(Math.abs(report.undepositedCentavos))}.
					Check the slips before verifying.
				</p>
			) : null}
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<div>
				<Button
					type="button"
					disabled={verify.isPending || report.deposits.length === 0}
					onClick={() => void send()}
				>
					{verify.isPending ? "Verifying…" : "Verify report"}
				</Button>
			</div>
		</div>
	)
}

function ReportList({
	mode,
	reports,
	canVerify,
}: {
	mode: CollectionsMode
	reports: CollectionReportSummary[]
	canVerify: boolean
}) {
	const [selected, setSelected] = useState<number | null>(null)
	if (reports.length === 0) {
		return <p className="bg-card rounded-xl border p-6 text-sm">No reports to show.</p>
	}
	return (
		<ul className="flex flex-col gap-4" aria-label="Collection reports">
			{reports.map(report => (
				<ReportCard
					key={report.id}
					report={report}
					showCollector={mode === "supervisor"}
					selected={selected === report.id}
					onSelect={() => setSelected(current => (current === report.id ? null : report.id))}
				>
					{selected === report.id ? (
						<ReportDetail mode={mode} id={report.id} canVerify={canVerify} />
					) : null}
				</ReportCard>
			))}
		</ul>
	)
}

function CloseDayButton({ day }: { day: OpenCollectionDay }) {
	const close = useCloseDayMutation()
	const [error, setError] = useState<string | null>(null)

	async function send() {
		setError(null)
		try {
			const report = await close.mutateAsync({
				businessDate: day.businessDate,
				locationId: day.locationId,
			})
			toast.success(
				`Day closed as RCD-${report.id}: ${report.receiptCount} receipts, ${pesos(report.totalCentavos)}`
			)
		} catch (caught) {
			setError(errorMessage(caught, "payments.onsite:collect"))
		}
	}

	return (
		<div className="flex flex-col gap-2">
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<div>
				<Button type="button" disabled={close.isPending} onClick={() => void send()}>
					{close.isPending ? "Closing…" : "Close this day"}
				</Button>
			</div>
		</div>
	)
}

function Status({ children }: { children: ReactNode }) {
	return (
		<p className="text-muted-foreground text-sm" role="status">
			{children}
		</p>
	)
}

/**
 * My collections (PAY-10, TOR VIII.1-3). A collecting officer closes each day
 * of their onsite collections, which locks those Payments into a Report of
 * Collections and Deposits, then records the bank deposits with a photo of
 * each slip. Someone else verifies the report.
 */
export function MyCollectionsView() {
	const hydrated = useHydrated()
	const [filter, setFilter] = useState<CollectionReportStatus | "all">("all")
	const openDays = useMyOpenDaysQuery()
	const reports = useMyReportsQuery(filter)
	const forbidden =
		(openDays.error instanceof ApiError && openDays.error.status === 403) ||
		(reports.error instanceof ApiError && reports.error.status === 403)

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={Ticket01Icon}
				title="My collections"
				description="Close each day of your onsite collections, then record the bank deposit with a photo of the slip. A closed day cannot take new payments, and a supervisor verifies the report. Every step is recorded in the audit log."
			/>

			{forbidden ? (
				<p role="alert" className="text-sm">
					You do not have access to collections. This needs the payments.onsite:collect permission.
					This attempt has been recorded.
				</p>
			) : (
				<>
					<div className="flex flex-col gap-3">
						<h2 className="text-base font-semibold">Days to close</h2>
						{!hydrated || openDays.isPending ? (
							<Status>Loading your collections…</Status>
						) : openDays.isError ? (
							<p role="alert" className="text-sm">
								{openDays.error.message}
							</p>
						) : openDays.data.days.length === 0 ? (
							<p className="bg-card rounded-xl border p-6 text-sm">
								Every day of your collections is closed.
							</p>
						) : (
							<ul className="flex flex-col gap-4" aria-label="Days to close">
								{openDays.data.days.map(day => (
									<OpenDayCard
										key={`${day.businessDate}-${day.locationId}`}
										day={day}
										showCollector={false}
										action={<CloseDayButton day={day} />}
									/>
								))}
							</ul>
						)}
					</div>

					<div className="flex flex-col gap-3">
						<h2 className="text-base font-semibold">My reports</h2>
						<FilterButtons filter={filter} onChange={setFilter} />
						{!hydrated || reports.isPending ? (
							<Status>Loading your reports…</Status>
						) : reports.isError ? (
							<p role="alert" className="text-sm">
								{reports.error.message}
							</p>
						) : (
							<ReportList mode="mine" reports={reports.data.reports} canVerify={false} />
						)}
					</div>
				</>
			)}
		</section>
	)
}

/**
 * Collection reports (PAY-10). Supervisors with `payments.deposits:verify`
 * see the reports and the days still open in their Scope, with days not
 * closed by the next working day flagged overdue, and verify reports they did
 * not collect themselves.
 */
export function CollectionReportsView() {
	const hydrated = useHydrated()
	const [filter, setFilter] = useState<CollectionReportStatus | "all">("closed")
	const overview = useCollectionOverviewQuery(filter)
	const forbidden = overview.error instanceof ApiError && overview.error.status === 403

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={CheckmarkCircle02Icon}
				title="Collection reports"
				description="Daily Reports of Collections and Deposits from collecting officers in your scope. Check each deposit slip against the collections, then verify the report. Days not closed by the next working day are flagged overdue."
			/>

			{forbidden ? (
				<p role="alert" className="text-sm">
					You do not have access to collection reports. This needs the payments.deposits:verify
					permission. This attempt has been recorded.
				</p>
			) : !hydrated || overview.isPending ? (
				<Status>Loading collection reports…</Status>
			) : overview.isError ? (
				<p role="alert" className="text-sm">
					{overview.error.message}
				</p>
			) : (
				<>
					<div className="flex flex-col gap-3">
						<h2 className="text-base font-semibold">Days not closed</h2>
						{overview.data.openDays.length === 0 ? (
							<p className="bg-card rounded-xl border p-6 text-sm">
								Every day of collections is closed.
							</p>
						) : (
							<ul className="flex flex-col gap-4" aria-label="Days not closed">
								{overview.data.openDays.map(day => (
									<OpenDayCard
										key={`${day.collectorId}-${day.businessDate}-${day.locationId}`}
										day={day}
										showCollector
									/>
								))}
							</ul>
						)}
					</div>
					<div className="flex flex-col gap-3">
						<h2 className="text-base font-semibold">Reports</h2>
						<FilterButtons filter={filter} onChange={setFilter} />
						<ReportList mode="supervisor" reports={overview.data.reports} canVerify />
					</div>
				</>
			)}
		</section>
	)
}
