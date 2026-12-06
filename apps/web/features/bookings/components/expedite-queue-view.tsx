"use client"

import { useState } from "react"
import { Clock01Icon } from "@hugeicons/core-free-icons"
import { toast } from "sonner"

import type {
	ExpediteQueueFilter,
	ExpediteQueueRequest,
	StaffExpediteRequest,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { cn } from "@/core/lib/utils"
import {
	expediteDocumentUrl,
	useApproveExpediteMutation,
	useExpediteQueueQuery,
	useExpediteSlotsQuery,
	useRejectExpediteMutation,
} from "@/features/bookings/api/expedite.hooks"
import {
	expediteSlotLabel,
	expediteStatusLabel,
	expediteStatusVariant,
} from "@/features/bookings/lib/expedite"
import { useAvailableLocationsQuery } from "@/features/locations/api/locations.hooks"
import { formatPolicyDate } from "@/features/policies/lib/policy-documents"
import { dateLabel, manilaDateKey, slotTimeRange } from "@/features/schedules/lib/calendar"
import { useAvailableServicesQuery } from "@/features/services/api/services.hooks"
import { feeInPesos } from "@/features/services/lib/fee"

const VIEWS: { value: ExpediteQueueFilter; label: string; empty: string }[] = [
	{ value: "pending", label: "Waiting", empty: "No expedite request is waiting in your scope." },
	{ value: "approved", label: "Approved", empty: "No approved requests match." },
	{ value: "rejected", label: "Rejected", empty: "No rejected requests match." },
	{ value: "all", label: "All", empty: "No expedite requests match." },
]

const selectClassName =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-lg border px-3 text-sm focus-visible:ring-[3px]"

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const dateTimeFormatter = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

function newIdempotencyKey(): string {
	return crypto.randomUUID()
}

function pesos(centavos: number): string {
	return `₱${Number(feeInPesos(centavos)).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

/**
 * Expedite approvals (BKG-6, TOR §VIII.3): staff with
 * `bookings.expedite:approve` see the requests inside their Scope, read the
 * reason and the travel document, and either assign a time (a full slot may
 * be chosen; it then holds one more than its capacity) or reject with a
 * reason the client sees. Either way the client is notified.
 *
 * Hydration-safe: the list shows its loading line on the server and on the
 * first client render.
 */
export function ExpediteQueueView() {
	const hydrated = useHydrated()
	const [view, setView] = useState<ExpediteQueueFilter>("pending")
	// RON-297: narrow the list by Service, Location and requested date.
	const [serviceId, setServiceId] = useState<number | null>(null)
	const [locationId, setLocationId] = useState<number | null>(null)
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const services = useAvailableServicesQuery()
	const locations = useAvailableLocationsQuery()
	const filter: ExpediteQueueRequest = {
		status: view,
		...(serviceId === null ? {} : { serviceId }),
		...(locationId === null ? {} : { locationId }),
		...(DATE_PATTERN.test(dateFrom) ? { dateFrom } : {}),
		...(DATE_PATTERN.test(dateTo) ? { dateTo } : {}),
	}
	const filtered =
		serviceId !== null ||
		locationId !== null ||
		filter.dateFrom !== undefined ||
		filter.dateTo !== undefined
	const queue = useExpediteQueueQuery(filter)
	const loading = !hydrated || queue.isPending
	const current = VIEWS.find(option => option.value === view) ?? VIEWS[0]
	const forbidden = queue.error instanceof ApiError && queue.error.status === 403

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={Clock01Icon}
				title="Expedite requests"
				description="Clients asking for a date with no open slots. Assign a time to approve, or reject with a reason."
			/>

			<div
				className="bg-card grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-5"
				aria-label="Filter expedite requests"
				role="group"
			>
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="expedite-filter-service">Service</Label>
					<select
						id="expedite-filter-service"
						className={selectClassName}
						value={serviceId ?? ""}
						onChange={event => setServiceId(event.target.value ? Number(event.target.value) : null)}
					>
						<option value="">All services</option>
						{(hydrated ? (services.data ?? []) : []).map(item => (
							<option key={item.id} value={item.id}>
								{item.name}
							</option>
						))}
					</select>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="expedite-filter-location">Location</Label>
					<select
						id="expedite-filter-location"
						className={selectClassName}
						value={locationId ?? ""}
						onChange={event =>
							setLocationId(event.target.value ? Number(event.target.value) : null)
						}
					>
						<option value="">All locations</option>
						{(hydrated ? (locations.data ?? []) : []).map(item => (
							<option key={item.id} value={item.id}>
								{item.name}
							</option>
						))}
					</select>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="expedite-filter-from">Requested from</Label>
					<Input
						id="expedite-filter-from"
						type="date"
						value={dateFrom}
						onChange={event => setDateFrom(event.target.value)}
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="expedite-filter-to">Requested until</Label>
					<Input
						id="expedite-filter-to"
						type="date"
						min={dateFrom || undefined}
						value={dateTo}
						onChange={event => setDateTo(event.target.value)}
					/>
				</div>
				<div className="flex items-end">
					<Button
						type="button"
						variant="outline"
						disabled={!filtered}
						onClick={() => {
							setServiceId(null)
							setLocationId(null)
							setDateFrom("")
							setDateTo("")
						}}
					>
						Clear filters
					</Button>
				</div>
			</div>

			<div className="flex flex-wrap gap-2" role="tablist" aria-label="Expedite request lists">
				{VIEWS.map(option => (
					<button
						key={option.value}
						type="button"
						role="tab"
						aria-selected={view === option.value}
						onClick={() => setView(option.value)}
						className={cn(
							buttonVariants({ variant: view === option.value ? "default" : "outline", size: "sm" })
						)}
					>
						{option.label}
					</button>
				))}
			</div>

			{loading ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading requests…
				</p>
			) : queue.isError ? (
				<div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4" role="alert">
					<p className="text-sm">
						{forbidden ? "Your account cannot approve expedite requests." : queue.error.message}
					</p>
					{forbidden ? null : (
						<Button className="mt-3" variant="outline" onClick={() => void queue.refetch()}>
							Retry
						</Button>
					)}
				</div>
			) : (queue.data ?? []).length === 0 ? (
				<p className="text-muted-foreground text-sm">{current?.empty}</p>
			) : (
				<div className="flex flex-col gap-4">
					{(queue.data ?? []).map(request => (
						<RequestCard key={request.bookingId} request={request} />
					))}
				</div>
			)}
		</section>
	)
}

function RequestCard({ request }: { request: StaffExpediteRequest }) {
	const [mode, setMode] = useState<"view" | "approve" | "reject">("view")
	const waiting = request.status === "pending_approval"

	return (
		<article className="bg-card flex flex-col gap-3 rounded-xl border p-4">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="min-w-0">
					<p className="font-mono text-sm font-semibold">{request.referenceNumber}</p>
					<p className="font-medium">{request.clientName}</p>
					<p className="text-muted-foreground text-sm">
						{request.clientEmail ?? "No email"}
						{request.clientMobile ? ` · ${request.clientMobile}` : ""}
					</p>
				</div>
				<Badge variant={expediteStatusVariant(request.status)}>
					{expediteStatusLabel(request.status)}
				</Badge>
			</div>

			<dl className="grid gap-2 text-sm sm:grid-cols-2">
				<div>
					<dt className="text-muted-foreground">Service</dt>
					<dd>
						{request.serviceName} · {pesos(request.feeCentavos)}
					</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Location</dt>
					<dd>{request.locationName}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Requested date</dt>
					<dd className="font-medium">{formatPolicyDate(request.requestedDate)}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Sent</dt>
					<dd>{dateTimeFormatter.format(request.createdAt)}</dd>
				</div>
				<div className="sm:col-span-2">
					<dt className="text-muted-foreground">Reason</dt>
					<dd className="whitespace-pre-wrap">{request.reason}</dd>
				</div>
				<div className="sm:col-span-2">
					<dt className="text-muted-foreground">Travel document</dt>
					<dd>
						{request.hasTravelDocument ? (
							<a
								href={expediteDocumentUrl(request.bookingId)}
								className="text-primary underline-offset-4 hover:underline"
								target="_blank"
								rel="noreferrer"
							>
								Download {request.travelDocumentName ?? "document"}
							</a>
						) : (
							"None attached"
						)}
					</dd>
				</div>
				{request.decidedAt ? (
					<div className="sm:col-span-2">
						<dt className="text-muted-foreground">Decision</dt>
						<dd>
							{request.status === "rejected"
								? `Rejected: ${request.rejectionReason ?? ""}`
								: request.assignedSlot
									? `Approved for ${dateLabel(manilaDateKey(request.assignedSlot.startsAt))}, ${slotTimeRange(request.assignedSlot)}`
									: "Approved"}
							{` · ${request.decidedByName ?? "staff"}, ${dateTimeFormatter.format(request.decidedAt)}`}
						</dd>
					</div>
				) : null}
			</dl>

			{waiting && mode === "view" ? (
				<div className="flex flex-wrap gap-2">
					<Button type="button" onClick={() => setMode("approve")}>
						Approve and assign a time
					</Button>
					<Button type="button" variant="outline" onClick={() => setMode("reject")}>
						Reject
					</Button>
				</div>
			) : null}
			{waiting && mode === "approve" ? (
				<ApprovePanel request={request} onCancel={() => setMode("view")} />
			) : null}
			{waiting && mode === "reject" ? (
				<RejectPanel request={request} onCancel={() => setMode("view")} />
			) : null}
		</article>
	)
}

function ApprovePanel({
	request,
	onCancel,
}: {
	request: StaffExpediteRequest
	onCancel: () => void
}) {
	const [date, setDate] = useState(request.requestedDate)
	const [slotId, setSlotId] = useState<number | null>(null)
	const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
	const slots = useExpediteSlotsQuery(
		request.bookingId,
		/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
	)
	const approve = useApproveExpediteMutation()
	const chosen = (slots.data ?? []).find(slot => slot.id === slotId) ?? null

	async function confirm() {
		if (!chosen) return
		try {
			await approve.mutateAsync({
				bookingId: request.bookingId,
				scheduleSlotId: chosen.id,
				idempotencyKey,
			})
			toast.success(`${request.referenceNumber} approved. The client was notified to pay.`)
		} catch (error) {
			setIdempotencyKey(newIdempotencyKey())
			toast.error(error instanceof Error ? error.message : "The request could not be approved")
			void slots.refetch()
		}
	}

	return (
		<div className="border-border flex flex-col gap-3 rounded-lg border p-3">
			<div className="flex flex-wrap items-end gap-3">
				<div className="flex flex-col gap-1.5">
					<Label htmlFor={`expedite-date-${request.bookingId}`}>Date</Label>
					<Input
						id={`expedite-date-${request.bookingId}`}
						type="date"
						value={date}
						onChange={event => {
							setDate(event.target.value)
							setSlotId(null)
						}}
					/>
				</div>
				<p className="text-muted-foreground text-sm">
					Slots for {request.serviceName} at {request.locationName}.
				</p>
			</div>
			{slots.isPending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading slots…
				</p>
			) : slots.isError ? (
				<p className="text-destructive text-sm" role="alert">
					{slots.error.message}
				</p>
			) : (slots.data ?? []).length === 0 ? (
				<p className="text-sm">
					There are no slots on this date. Choose another date, or create a slot in Schedules first.
				</p>
			) : (
				<div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Slots">
					{(slots.data ?? []).map(slot => (
						<button
							key={slot.id}
							type="button"
							role="radio"
							aria-checked={slot.id === slotId}
							disabled={!slot.assignable}
							onClick={() => setSlotId(slot.id)}
							className="border-border hover:bg-muted/60 focus-visible:ring-ring/50 aria-checked:border-primary aria-checked:bg-primary/5 rounded-md border px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
						>
							<span className="block font-medium">{slotTimeRange(slot)}</span>
							<span className="text-muted-foreground block text-xs">
								{slot.assignable ? expediteSlotLabel(slot) : "Not available"}
							</span>
						</button>
					))}
				</div>
			)}
			<div className="flex flex-wrap justify-end gap-2">
				<Button type="button" variant="outline" onClick={onCancel}>
					Cancel
				</Button>
				<Button
					type="button"
					disabled={!chosen || approve.isPending}
					onClick={() => void confirm()}
				>
					{approve.isPending ? "Approving…" : "Approve"}
				</Button>
			</div>
		</div>
	)
}

function RejectPanel({
	request,
	onCancel,
}: {
	request: StaffExpediteRequest
	onCancel: () => void
}) {
	const [reason, setReason] = useState("")
	const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
	const reject = useRejectExpediteMutation()

	async function confirm() {
		try {
			await reject.mutateAsync({
				bookingId: request.bookingId,
				reason: reason.trim(),
				idempotencyKey,
			})
			toast.success(`${request.referenceNumber} rejected. The client was notified.`)
		} catch (error) {
			setIdempotencyKey(newIdempotencyKey())
			toast.error(error instanceof Error ? error.message : "The request could not be rejected")
		}
	}

	return (
		<div className="border-border flex flex-col gap-3 rounded-lg border p-3">
			<div className="flex flex-col gap-1.5">
				<Label htmlFor={`expedite-reject-${request.bookingId}`}>Reason (the client sees it)</Label>
				<Textarea
					id={`expedite-reject-${request.bookingId}`}
					rows={2}
					maxLength={500}
					value={reason}
					onChange={event => setReason(event.target.value)}
				/>
			</div>
			<div className="flex flex-wrap justify-end gap-2">
				<Button type="button" variant="outline" onClick={onCancel}>
					Cancel
				</Button>
				<Button
					type="button"
					variant="destructive"
					disabled={reason.trim().length < 5 || reject.isPending}
					onClick={() => void confirm()}
				>
					{reject.isPending ? "Rejecting…" : "Reject request"}
				</Button>
			</div>
		</div>
	)
}
