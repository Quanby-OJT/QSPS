"use client"

import { useState, type FormEvent } from "react"
import type { Route } from "next"
import Link from "next/link"
import { Search01Icon } from "@hugeicons/core-free-icons"
import { toast } from "sonner"

import { isBookingReference, type StaffBooking, type StaffBookingItem } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { ApiError } from "@/core/lib/api-error"
import { cn } from "@/core/lib/utils"
import {
	useMarkPaidMutation,
	useOverrideCancelMutation,
	useReinstateBookingMutation,
	useStaffBookingLookupQuery,
	useStaffRescheduleMutation,
	useStaffRescheduleSlotsQuery,
} from "@/features/bookings/api/staff-bookings.hooks"
import { itemStatusLabel, manilaDateTimeLabel } from "@/features/bookings/lib/booking-display"
import {
	canMarkPaid,
	canOverrideCancel,
	canReinstate,
	canStaffReschedule,
	MIN_STAFF_REASON_LENGTH,
	reasonReady,
	staffBookingStatusLabel,
	staffBookingStatusVariant,
	staffCancelReasonLabel,
	staffSlotLabel,
} from "@/features/bookings/lib/staff-bookings"
import { dateLabel, manilaDateKey, slotTimeRange } from "@/features/schedules/lib/calendar"
import { feeInPesos } from "@/features/services/lib/fee"

function newIdempotencyKey(): string {
	return crypto.randomUUID()
}

function pesos(centavos: number): string {
	return `₱${Number(feeInPesos(centavos)).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

interface StaffBookingViewProps {
	/** Holds `bookings.all:reschedule`. */
	canReschedule: boolean
	/** Holds `bookings.all:override`. */
	canOverride: boolean
	/**
	 * May open a Booking Item's processing page (`processing.queue:read`),
	 * e.g. to print the Request for Payment before the client has paid.
	 */
	canOpenProcessing?: boolean
}

/**
 * Manage bookings (BKG-8, TOR §VIII.3): staff with `bookings.all:read` find a
 * Booking inside their Scope by its Reference Number. With
 * `bookings.all:reschedule` they move a booked service to another slot,
 * regardless of the client's reschedule limit; with `bookings.all:override`
 * they reinstate a cancelled Booking or cancel a paid one. Every change needs
 * a reason, is audited, and notifies the client. The API checks the keys and
 * the Scope again; the buttons only follow them.
 */
export function StaffBookingView({
	canReschedule,
	canOverride,
	canOpenProcessing = false,
}: StaffBookingViewProps) {
	const [typed, setTyped] = useState("")
	const [referenceNumber, setReferenceNumber] = useState<string | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	const lookup = useStaffBookingLookupQuery(referenceNumber)

	function search(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const value = typed.trim().toUpperCase()
		// A new QSPS reference, or the original reference of an imported booking (MIG-3).
		if (!isBookingReference(value)) {
			setFormError("Enter a Reference Number like QSPS-261202-AB12CD or BOQ-2024-0001")
			return
		}
		setFormError(null)
		if (value === referenceNumber) void lookup.refetch()
		else setReferenceNumber(value)
	}

	const notFound = lookup.error instanceof ApiError && lookup.error.status === 404
	const forbidden = lookup.error instanceof ApiError && lookup.error.status === 403

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={Search01Icon}
				title="Manage bookings"
				description="Find a booking by its Reference Number to reschedule a service or apply an override. Every change needs a reason and notifies the client."
			/>

			<form className="flex flex-wrap items-end gap-3" onSubmit={search} noValidate>
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="staff-booking-reference">Reference Number</Label>
					<Input
						id="staff-booking-reference"
						className="w-64 font-mono uppercase"
						placeholder="QSPS-261202-AB12CD"
						value={typed}
						onChange={event => setTyped(event.target.value)}
						aria-invalid={formError !== null}
						aria-describedby={formError ? "staff-booking-reference-error" : undefined}
					/>
				</div>
				<Button type="submit" disabled={lookup.isFetching}>
					{lookup.isFetching ? "Searching…" : "Find booking"}
				</Button>
				{formError ? (
					<p id="staff-booking-reference-error" className="text-destructive w-full text-sm">
						{formError}
					</p>
				) : null}
			</form>

			{referenceNumber === null ? null : lookup.isPending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Looking up {referenceNumber}…
				</p>
			) : lookup.isError ? (
				<div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4" role="alert">
					<p className="text-sm">
						{forbidden
							? "Your account cannot view bookings."
							: notFound
								? `No booking ${referenceNumber} was found in your scope.`
								: lookup.error.message}
					</p>
				</div>
			) : (
				<BookingDetail
					booking={lookup.data}
					canReschedule={canReschedule}
					canOverride={canOverride}
					canOpenProcessing={canOpenProcessing}
				/>
			)}
		</section>
	)
}

function BookingDetail({
	booking,
	canReschedule,
	canOverride,
	canOpenProcessing,
}: {
	booking: StaffBooking
	canReschedule: boolean
	canOverride: boolean
	canOpenProcessing: boolean
}) {
	const cancelReason = staffCancelReasonLabel(booking.cancelReason)
	const showReinstate = canOverride && canReinstate(booking)
	const showCancel = canOverride && canOverrideCancel(booking)
	const showMarkPaid = canOverride && canMarkPaid(booking)
	const overrideAction: OverrideAction | null = showReinstate
		? "reinstate"
		: showCancel
			? "cancel"
			: showMarkPaid
				? "markPaid"
				: null

	return (
		<article className="bg-card flex flex-col gap-4 rounded-xl border p-4">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="min-w-0">
					<p className="font-mono text-sm font-semibold">{booking.referenceNumber}</p>
					<p className="font-medium">{booking.clientName}</p>
					<p className="text-muted-foreground text-sm">
						{booking.clientEmail ?? "No email"}
						{booking.clientMobile ? ` · ${booking.clientMobile}` : ""}
					</p>
				</div>
				<Badge variant={staffBookingStatusVariant(booking.status)}>
					{staffBookingStatusLabel(booking.status)}
				</Badge>
			</div>

			<dl className="grid gap-2 text-sm sm:grid-cols-3">
				<div>
					<dt className="text-muted-foreground">Total</dt>
					<dd>{pesos(booking.totalCentavos)}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Booked</dt>
					<dd>{manilaDateTimeLabel(booking.createdAt)}</dd>
				</div>
				{booking.holdExpiresAt ? (
					<div>
						<dt className="text-muted-foreground">Pay by</dt>
						<dd>{manilaDateTimeLabel(booking.holdExpiresAt)}</dd>
					</div>
				) : null}
				{booking.cancelledAt ? (
					<div>
						<dt className="text-muted-foreground">Cancelled</dt>
						<dd>
							{manilaDateTimeLabel(booking.cancelledAt)}
							{cancelReason ? ` · ${cancelReason}` : ""}
						</dd>
					</div>
				) : null}
			</dl>

			<div className="flex flex-col gap-3">
				<h2 className="text-sm font-semibold">Services</h2>
				{booking.items.map(item => (
					<ItemRow
						key={item.id}
						booking={booking}
						item={item}
						canReschedule={canReschedule && canStaffReschedule(booking, item)}
						canOpenProcessing={canOpenProcessing}
					/>
				))}
			</div>

			{overrideAction ? (
				<OverridePanel booking={booking} action={overrideAction} />
			) : canOverride ? null : (
				<p className="text-muted-foreground text-xs">
					Your account cannot reinstate, cancel or mark bookings paid (bookings.all:override).
				</p>
			)}
		</article>
	)
}

function ItemRow({
	booking,
	item,
	canReschedule,
	canOpenProcessing,
}: {
	booking: StaffBooking
	item: StaffBookingItem
	canReschedule: boolean
	canOpenProcessing: boolean
}) {
	const [open, setOpen] = useState(false)

	return (
		<div className="border-border flex flex-col gap-3 rounded-lg border p-3">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="min-w-0 text-sm">
					<p className="font-medium">
						{item.serviceName} · {pesos(item.feeCentavos)}
					</p>
					<p className="text-muted-foreground">
						{item.locationName} · {dateLabel(manilaDateKey(item.startsAt))}, {slotTimeRange(item)}
					</p>
					<p className="text-muted-foreground text-xs">
						Client reschedules used: {item.rescheduleCount}
						{item.slotDisabled ? " · This slot is closed or its date is blocked" : ""}
					</p>
				</div>
				<div className="flex items-center gap-2">
					<Badge variant="outline">{itemStatusLabel(item.status)}</Badge>
					{canOpenProcessing ? (
						<Link
							href={`/processing/${item.id}` as Route}
							className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
							aria-label={`Open ${item.serviceName} in Processing`}
						>
							Open in Processing
						</Link>
					) : null}
					{canReschedule && !open ? (
						<Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
							Reschedule
						</Button>
					) : null}
				</div>
			</div>
			{canReschedule && open ? (
				<ReschedulePanel booking={booking} item={item} onClose={() => setOpen(false)} />
			) : null}
		</div>
	)
}

function ReschedulePanel({
	booking,
	item,
	onClose,
}: {
	booking: StaffBooking
	item: StaffBookingItem
	onClose: () => void
}) {
	const [date, setDate] = useState(manilaDateKey(item.startsAt))
	const [slotId, setSlotId] = useState<number | null>(null)
	const [reason, setReason] = useState("")
	const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
	const slots = useStaffRescheduleSlotsQuery(
		booking.id,
		item.id,
		/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
	)
	const reschedule = useStaffRescheduleMutation()
	const chosen = (slots.data ?? []).find(slot => slot.id === slotId) ?? null

	async function confirm() {
		if (!chosen) return
		try {
			await reschedule.mutateAsync({
				bookingId: booking.id,
				bookingItemId: item.id,
				scheduleSlotId: chosen.id,
				reason: reason.trim(),
				idempotencyKey,
			})
			toast.success(
				`${item.serviceName} moved to ${dateLabel(manilaDateKey(chosen.startsAt))}, ${slotTimeRange(chosen)}. The client was notified.`
			)
			onClose()
		} catch (error) {
			setIdempotencyKey(newIdempotencyKey())
			toast.error(error instanceof Error ? error.message : "The service could not be rescheduled")
			void slots.refetch()
		}
	}

	return (
		<div className="bg-muted/30 flex flex-col gap-3 rounded-md p-3">
			<div className="flex flex-wrap items-end gap-3">
				<div className="flex flex-col gap-1.5">
					<Label htmlFor={`staff-reschedule-date-${item.id}`}>Date</Label>
					<Input
						id={`staff-reschedule-date-${item.id}`}
						type="date"
						value={date}
						onChange={event => {
							setDate(event.target.value)
							setSlotId(null)
						}}
					/>
				</div>
				<p className="text-muted-foreground text-sm">
					The client&apos;s reschedule limit does not apply. A full slot cannot be chosen; raise its
					capacity in Schedules first.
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
				<p className="text-sm">There are no slots on this date. Choose another date.</p>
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
							className="border-border hover:bg-muted/60 focus-visible:ring-ring/50 aria-checked:border-primary aria-checked:bg-primary/5 bg-background rounded-md border px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
						>
							<span className="block font-medium">{slotTimeRange(slot)}</span>
							<span className="text-muted-foreground block text-xs">
								{staffSlotLabel(slot, slot.id === item.scheduleSlotId)}
							</span>
						</button>
					))}
				</div>
			)}
			<ReasonField id={`staff-reschedule-reason-${item.id}`} value={reason} onChange={setReason} />
			<div className="flex flex-wrap justify-end gap-2">
				<Button type="button" variant="outline" onClick={onClose}>
					Cancel
				</Button>
				<Button
					type="button"
					disabled={!chosen || !reasonReady(reason) || reschedule.isPending}
					onClick={() => void confirm()}
				>
					{reschedule.isPending ? "Moving…" : "Move service"}
				</Button>
			</div>
		</div>
	)
}

type OverrideAction = "reinstate" | "cancel" | "markPaid"

const OVERRIDE_TITLES: Record<OverrideAction, string> = {
	reinstate: "Reinstate booking",
	cancel: "Cancel paid booking",
	markPaid: "Mark as paid",
}

const OVERRIDE_EXPLANATIONS: Record<OverrideAction, string> = {
	reinstate:
		"The booking goes back to awaiting payment with a new hold, and each service takes its place back (a slot may go over capacity).",
	cancel:
		"The booking is cancelled and its places are released. This does not refund the payment; file a refund in Refunds if one is due.",
	markPaid:
		"Records a manual payment for the booking total, marks the booking paid, issues the e-Receipt and notifies the client. Use it only when the money reached BOQ outside QSPS. Manual payments are reported apart from gateway and cashier payments.",
}

function OverridePanel({ booking, action }: { booking: StaffBooking; action: OverrideAction }) {
	const [open, setOpen] = useState(false)
	const [reason, setReason] = useState("")
	const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
	const reinstate = useReinstateBookingMutation()
	const cancel = useOverrideCancelMutation()
	const markPaid = useMarkPaidMutation()
	const pending = reinstate.isPending || cancel.isPending || markPaid.isPending

	async function confirm() {
		const input = { bookingId: booking.id, reason: reason.trim(), idempotencyKey }
		try {
			if (action === "reinstate") {
				await reinstate.mutateAsync(input)
				toast.success(
					`${booking.referenceNumber} reinstated. The client was notified to pay before the new deadline.`
				)
			} else if (action === "markPaid") {
				await markPaid.mutateAsync(input)
				toast.success(
					`${booking.referenceNumber} marked as paid. The e-Receipt was issued and the client was notified.`
				)
			} else {
				await cancel.mutateAsync(input)
				toast.success(
					`${booking.referenceNumber} cancelled. The client was notified. Any refund is handled in Refunds.`
				)
			}
			setOpen(false)
			setReason("")
			setIdempotencyKey(newIdempotencyKey())
		} catch (error) {
			setIdempotencyKey(newIdempotencyKey())
			toast.error(error instanceof Error ? error.message : "The override could not be applied")
		}
	}

	const title = OVERRIDE_TITLES[action]
	const explanation = OVERRIDE_EXPLANATIONS[action]

	if (!open) {
		return (
			<div className="flex flex-wrap justify-end gap-2">
				<Button
					type="button"
					variant={action === "cancel" ? "destructive" : "default"}
					onClick={() => setOpen(true)}
				>
					{title}
				</Button>
			</div>
		)
	}

	return (
		<div className="border-border flex flex-col gap-3 rounded-lg border p-3">
			<p className="text-sm font-semibold">{title}</p>
			<p className="text-muted-foreground text-sm">{explanation}</p>
			<ReasonField id={`staff-override-reason-${booking.id}`} value={reason} onChange={setReason} />
			<div className="flex flex-wrap justify-end gap-2">
				<Button type="button" variant="outline" onClick={() => setOpen(false)}>
					Back
				</Button>
				<Button
					type="button"
					variant={action === "cancel" ? "destructive" : "default"}
					disabled={!reasonReady(reason) || pending}
					onClick={() => void confirm()}
				>
					{pending ? "Saving…" : title}
				</Button>
			</div>
		</div>
	)
}

function ReasonField({
	id,
	value,
	onChange,
}: {
	id: string
	value: string
	onChange: (value: string) => void
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<Label htmlFor={id}>Reason (recorded in the audit log)</Label>
			<Textarea
				id={id}
				rows={2}
				maxLength={500}
				value={value}
				onChange={event => onChange(event.target.value)}
			/>
			<p className="text-muted-foreground text-xs">
				At least {MIN_STAFF_REASON_LENGTH} characters.
			</p>
		</div>
	)
}
