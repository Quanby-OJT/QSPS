"use client"

import { useState, type FormEvent } from "react"
import { File01Icon } from "@hugeicons/core-free-icons"
import { toast } from "sonner"

import type { RefundRequest, RefundRequestKind, RefundRequestStatus } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { formatReferenceInput } from "@/core/lib/reference-number"
import {
	useDecideRefundRequestMutation,
	useFileRefundRequestMutation,
	useRefundRequestsQuery,
	useSettleRefundRequestMutation,
} from "@/features/payments/api/refund-requests.hooks"
import { bookingStatusLabel } from "@/features/payments/lib/cashier"
import { feeInPesos } from "@/features/services/lib/fee"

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

const KIND_LABELS: Record<RefundRequestKind, string> = {
	refund: "Refund",
	forfeiture: "Forfeiture",
}

const STATUS_LABELS: Record<RefundRequestStatus, string> = {
	requested: "Awaiting approval",
	approved: "Approved",
	settled: "Settled",
	rejected: "Rejected",
}

const FILTERS: readonly (RefundRequestStatus | "all")[] = [
	"requested",
	"approved",
	"settled",
	"rejected",
	"all",
]

function errorMessage(caught: unknown, permission: string): string {
	if (caught instanceof ApiError && caught.status === 403) {
		return caught.message && caught.message !== "Forbidden"
			? caught.message
			: `This needs the ${permission} permission. This attempt has been recorded.`
	}
	return caught instanceof Error ? caught.message : "Something went wrong"
}

/**
 * Refunds and forfeitures (PAY-7, TOR VIII.3). Staff with
 * `payments.refunds:request` file a request against a paid booking; someone
 * else with `payments.refunds:approve` approves or rejects it, then marks an
 * approved refund settled with the reference of the payout made outside QSPS.
 */
export function RefundRequestsView({
	canRequest,
	canApprove,
}: {
	canRequest: boolean
	canApprove: boolean
}) {
	const hydrated = useHydrated()
	const [filter, setFilter] = useState<RefundRequestStatus | "all">("requested")
	const query = useRefundRequestsQuery(filter)
	const forbidden = query.error instanceof ApiError && query.error.status === 403

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={File01Icon}
				title="Refunds"
				description="Refund and forfeiture requests against paid bookings, including paid bookings that were later cancelled. Another approver decides each request, and a refund is marked settled with the reference of the payout made outside QSPS. Every step is recorded in the audit log."
			/>

			{canRequest ? <FileRequestForm /> : null}

			<div className="flex flex-wrap gap-2" role="group" aria-label="Show requests">
				{FILTERS.map(value => (
					<Button
						key={value}
						type="button"
						size="sm"
						variant={filter === value ? "default" : "outline"}
						aria-pressed={filter === value}
						onClick={() => setFilter(value)}
					>
						{value === "all" ? "All" : STATUS_LABELS[value]}
					</Button>
				))}
			</div>

			{forbidden ? (
				<p role="alert" className="text-sm">
					You do not have access to refund requests. Viewing them needs the
					payments.transactions:read permission. This attempt has been recorded.
				</p>
			) : !hydrated || query.isPending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading refund requests…
				</p>
			) : query.isError ? (
				<p role="alert" className="text-sm">
					{query.error.message}
				</p>
			) : query.data.requests.length === 0 ? (
				<p className="bg-card rounded-xl border p-6 text-sm">No requests to show.</p>
			) : (
				<ul className="flex flex-col gap-4" aria-label="Refund and forfeiture requests">
					{query.data.requests.map(request => (
						<RequestCard key={request.id} request={request} canApprove={canApprove} />
					))}
				</ul>
			)}
		</section>
	)
}

function FileRequestForm() {
	const file = useFileRefundRequestMutation()
	const [kind, setKind] = useState<RefundRequestKind>("refund")
	const [reference, setReference] = useState("")
	const [reason, setReason] = useState("")
	const [includeConvenienceFee, setIncludeConvenienceFee] = useState(false)
	const [error, setError] = useState<string | null>(null)
	// RON-300: refunding the convenience fee too is a staff choice, refunds only.
	const withFee = kind === "refund" && includeConvenienceFee

	async function submit(event: FormEvent) {
		event.preventDefault()
		setError(null)
		if (withFee && reason.trim().length < 3) {
			setError("Say why the convenience fee is refunded too.")
			return
		}
		try {
			const result = await file.mutateAsync({
				referenceNumber: reference,
				kind,
				reason,
				includeConvenienceFee: withFee,
			})
			toast.success(
				kind === "refund"
					? `Refund requested. The booking is now ${bookingStatusLabel(result.bookingStatus).toLowerCase()}.`
					: "Forfeiture requested. It waits for an approver."
			)
			setReference("")
			setReason("")
			setIncludeConvenienceFee(false)
		} catch (caught) {
			setError(errorMessage(caught, "payments.refunds:request"))
		}
	}

	return (
		<form
			onSubmit={submit}
			className="bg-card flex flex-col gap-4 rounded-xl border p-4 sm:p-6"
			aria-label="File a refund or forfeiture"
		>
			<h2 className="text-base font-semibold">File a request</h2>
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 text-sm font-medium">Type</legend>
				<div className="flex flex-wrap gap-2">
					{(["refund", "forfeiture"] as const).map(value => (
						<label
							key={value}
							htmlFor={`refund-kind-${value}`}
							className="has-[:checked]:border-primary flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
						>
							<input
								id={`refund-kind-${value}`}
								type="radio"
								name="refund-kind"
								value={value}
								checked={kind === value}
								onChange={() => setKind(value)}
								className="accent-primary size-4"
							/>
							{value === "refund" ? "Refund to the client" : "Forfeit after a no-show"}
						</label>
					))}
				</div>
			</fieldset>
			<div className="flex max-w-sm flex-col gap-2">
				<Label htmlFor="refund-reference">
					Reference Number of the paid (or paid, then cancelled) booking
				</Label>
				<Input
					id="refund-reference"
					value={reference}
					onChange={event => setReference(formatReferenceInput(event.target.value))}
					placeholder="QSPS-261201-AB12CD"
					autoComplete="off"
				/>
			</div>
			<div className="flex flex-col gap-2">
				<Label htmlFor="refund-reason">Reason</Label>
				<Textarea
					id="refund-reason"
					value={reason}
					onChange={event => setReason(event.target.value)}
					rows={3}
					maxLength={1000}
					placeholder="Why the money should be returned or forfeited"
				/>
			</div>
			{kind === "refund" ? (
				<div className="flex flex-col gap-1">
					<label htmlFor="refund-include-fee" className="flex items-center gap-2 text-sm">
						<input
							id="refund-include-fee"
							type="checkbox"
							checked={includeConvenienceFee}
							onChange={event => setIncludeConvenienceFee(event.target.checked)}
							className="accent-primary size-4"
						/>
						Include convenience fee
					</label>
					<p className="text-muted-foreground text-xs">
						Off by default: booking terms say the convenience fee is not refunded. Ticking it needs
						a reason; nothing changes if the payment had no convenience fee.
					</p>
				</div>
			) : null}
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<div>
				<Button type="submit" disabled={file.isPending}>
					{file.isPending ? "Filing…" : "File request"}
				</Button>
			</div>
		</form>
	)
}

function RequestCard({ request, canApprove }: { request: RefundRequest; canApprove: boolean }) {
	const mayDecide = canApprove && !request.requestedByYou

	return (
		<li className="bg-card flex flex-col gap-4 rounded-xl border p-4 sm:p-6">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex flex-col gap-1">
					<span className="font-mono text-base font-semibold">{request.referenceNumber}</span>
					<span className="text-muted-foreground text-sm">
						{request.clientName} · {request.clientEmail ?? "No email"}
					</span>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant={request.kind === "forfeiture" ? "destructive" : "default"}>
						{KIND_LABELS[request.kind]}
					</Badge>
					<Badge variant="outline">{STATUS_LABELS[request.status]}</Badge>
					<Badge variant="secondary">
						Booking {bookingStatusLabel(request.bookingStatus).toLowerCase()}
					</Badge>
				</div>
			</div>

			<dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
				<div>
					<dt className="text-muted-foreground">Amount paid</dt>
					<dd className="font-semibold">
						{request.amountCentavos === null ? "—" : pesos(request.amountCentavos)}
					</dd>
				</div>
				{request.kind === "refund" ? (
					<div>
						<dt className="text-muted-foreground">To refund</dt>
						<dd className="font-semibold">
							{request.refundCentavos === null ? "—" : pesos(request.refundCentavos)}
							{request.includeConvenienceFee ? (
								<span className="text-muted-foreground ml-1 text-xs font-normal">
									incl. convenience fee
								</span>
							) : null}
						</dd>
					</div>
				) : null}
				<div>
					<dt className="text-muted-foreground">Filed</dt>
					<dd>
						{DATE_TIME.format(request.createdAt)} by {request.requestedByName}
						{request.requestedByYou ? " (you)" : request.filedByClient ? " (the client)" : ""}
					</dd>
				</div>
				{request.decidedAt ? (
					<div>
						<dt className="text-muted-foreground">
							{request.status === "rejected" ? "Rejected" : "Approved"}
						</dt>
						<dd>
							{DATE_TIME.format(request.decidedAt)} by {request.decidedByName ?? "—"}
						</dd>
					</div>
				) : null}
				{request.settledAt ? (
					<div>
						<dt className="text-muted-foreground">Settled</dt>
						<dd>
							{DATE_TIME.format(request.settledAt)} by {request.settledByName ?? "—"} · Ref.{" "}
							<span className="font-mono">{request.settlementReference}</span>
						</dd>
					</div>
				) : null}
			</dl>
			<p className="text-sm">
				<span className="text-muted-foreground">Reason: </span>
				{request.reason}
			</p>
			{request.decisionNote ? (
				<p className="text-sm">
					<span className="text-muted-foreground">Approver&apos;s note: </span>
					{request.decisionNote}
				</p>
			) : null}
			{request.filedByClient ? (
				<p className="text-muted-foreground text-sm">
					Filed by the client with Cancel and request refund: the booking was cancelled and its
					places released. The convenience fee is not refunded.
				</p>
			) : null}
			{request.fromPaymentException ? (
				<p className="text-muted-foreground text-sm">
					Opened from a payment exception: settling it refunds that payment only and leaves the
					booking as it is.
				</p>
			) : null}

			{canApprove &&
			request.requestedByYou &&
			["requested", "approved"].includes(request.status) ? (
				<p className="text-muted-foreground text-sm">
					You filed this request, so another approver must decide and settle it.
				</p>
			) : null}
			{mayDecide && request.status === "requested" ? <DecideForm request={request} /> : null}
			{mayDecide && request.status === "approved" && request.kind === "refund" ? (
				<SettleForm request={request} />
			) : null}
		</li>
	)
}

function DecideForm({ request }: { request: RefundRequest }) {
	const decide = useDecideRefundRequestMutation()
	const [note, setNote] = useState("")
	const [error, setError] = useState<string | null>(null)

	async function send(decision: "approve" | "reject") {
		setError(null)
		try {
			await decide.mutateAsync({ id: request.id, decision, ...(note ? { note } : {}) })
			toast.success(
				decision === "approve"
					? `${KIND_LABELS[request.kind]} approved for ${request.referenceNumber}`
					: `${KIND_LABELS[request.kind]} rejected for ${request.referenceNumber}`
			)
		} catch (caught) {
			setError(errorMessage(caught, "payments.refunds:approve"))
		}
	}

	return (
		<div className="flex flex-col gap-3 border-t pt-4">
			<div className="flex flex-col gap-2">
				<Label htmlFor={`decision-note-${request.id}`}>Note (required to reject)</Label>
				<Textarea
					id={`decision-note-${request.id}`}
					value={note}
					onChange={event => setNote(event.target.value)}
					rows={2}
					maxLength={1000}
				/>
			</div>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<div className="flex flex-wrap gap-2">
				<Button type="button" disabled={decide.isPending} onClick={() => void send("approve")}>
					Approve
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={decide.isPending}
					onClick={() => void send("reject")}
				>
					Reject
				</Button>
			</div>
		</div>
	)
}

function SettleForm({ request }: { request: RefundRequest }) {
	const settle = useSettleRefundRequestMutation()
	const [reference, setReference] = useState("")
	const [error, setError] = useState<string | null>(null)

	async function submit(event: FormEvent) {
		event.preventDefault()
		setError(null)
		try {
			await settle.mutateAsync({ id: request.id, settlementReference: reference })
			toast.success(`Refund settled for ${request.referenceNumber}. The client has been notified.`)
		} catch (caught) {
			setError(errorMessage(caught, "payments.refunds:approve"))
		}
	}

	return (
		<form onSubmit={submit} className="flex flex-col gap-3 border-t pt-4">
			<div className="flex max-w-sm flex-col gap-2">
				<Label htmlFor={`settlement-${request.id}`}>
					Refund reference (bank, check or voucher no.)
				</Label>
				<Input
					id={`settlement-${request.id}`}
					value={reference}
					onChange={event => setReference(formatReferenceInput(event.target.value))}
					maxLength={100}
					autoComplete="off"
				/>
			</div>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<div>
				<Button type="submit" disabled={settle.isPending}>
					{settle.isPending ? "Saving…" : "Mark settled"}
				</Button>
			</div>
		</form>
	)
}
