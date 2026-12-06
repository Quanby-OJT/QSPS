"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { Search01Icon, StarIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useQueryClient } from "@tanstack/react-query"
import { QRCodeSVG } from "qrcode.react"
import { toast } from "sonner"

import {
	checkFormAnswers,
	type Booking,
	type BookingItemFormInput,
	type FormAnswerValue,
	type WalkInClient,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { BookingCheckoutError, BookingFormError } from "@/features/bookings/api/bookings.hooks"
import {
	useCreateVipBookingMutation,
	useVipClientLookupQuery,
	useVipFormQuery,
	useVipOptionsQuery,
	useVipPoliciesQuery,
	useVipSlotsQuery,
	VIP_FORM_UPLOAD_PATH,
	vipKeys,
} from "@/features/bookings/api/vip.hooks"
import {
	BookingFeeLines,
	feeLinesFromItems,
} from "@/features/bookings/components/booking-fee-lines"
import { BookingPolicies } from "@/features/bookings/components/booking-policies"
import {
	MIN_JUSTIFICATION_LENGTH,
	vipDayHasRoom,
	vipServicesAt,
	vipSlotLabel,
	vipUsageLabel,
} from "@/features/bookings/lib/vip"
import { clientEmailLabel, walkInLookupKind } from "@/features/bookings/lib/walk-in"
import { QuestionnaireFields } from "@/features/forms/components/questionnaire-fields"
import { formatPolicyDate, missingAcceptances } from "@/features/policies/lib/policy-documents"
import {
	dateLabel,
	manilaDateKey,
	manilaTime,
	slotTimeRange,
} from "@/features/schedules/lib/calendar"
import { feeInPesos } from "@/features/services/lib/fee"

const selectClassName =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-lg border px-3 text-sm focus-visible:ring-[3px]"

const choiceClassName =
	"border-border hover:bg-muted/60 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-primary/5 w-full rounded-lg border p-3 text-left outline-none transition-colors focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60"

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
 * VIP booking (BKG-7, TOR §VIII.3): staff with `bookings.vip:create` find an
 * existing client account, choose a Service, Location and slot (a full slot
 * is allowed; the booking goes over capacity), answer the questionnaire with
 * the client, state the justification, and confirm. The booking awaits
 * payment like any other: the client pays before being served.
 *
 * Hydration-safe: the lists show their loading line on the server and on the
 * first client render.
 */
export function VipBookingView() {
	const hydrated = useHydrated()
	const queryClient = useQueryClient()

	const [lookupText, setLookupText] = useState("")
	const [lookup, setLookup] = useState<string | null>(null)
	const [client, setClient] = useState<WalkInClient | null>(null)
	const [locationId, setLocationId] = useState<number | null>(null)
	const [serviceId, setServiceId] = useState<number | null>(null)
	const [date, setDate] = useState("")
	const [slotId, setSlotId] = useState<number | null>(null)
	const [answers, setAnswers] = useState<Record<string, FormAnswerValue>>({})
	const [formErrors, setFormErrors] = useState<Record<string, string>>({})
	const [justification, setJustification] = useState("")
	const [acceptedPolicyIds, setAcceptedPolicyIds] = useState<ReadonlySet<number>>(() => new Set())
	const [problem, setProblem] = useState<string | null>(null)
	const [booking, setBooking] = useState<Booking | null>(null)
	const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)

	const lookupQuery = useVipClientLookupQuery(lookup)
	// RON-302: only the Locations and Services inside the caller's Scope.
	const options = useVipOptionsQuery()
	const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
	const slots = useVipSlotsQuery(serviceId, locationId, validDate)
	const form = useVipFormQuery(serviceId)
	const policies = useVipPoliciesQuery(serviceId)
	const create = useCreateVipBookingMutation()

	const location = options.data?.locations.find(item => item.id === locationId) ?? null
	const servicesHere = vipServicesAt(options.data?.services ?? [], location)
	const service = options.data?.services.find(item => item.id === serviceId) ?? null
	const slot = slots.data?.slots.find(item => item.id === slotId) ?? null
	const stillToAccept = missingAcceptances(policies.data ?? [], acceptedPolicyIds)
	const dayHasRoom = slots.data ? vipDayHasRoom(slots.data) : false
	const loadingChoices = !hydrated || options.isPending
	const forbidden = lookupQuery.error instanceof ApiError && lookupQuery.error.status === 403
	const canCreate =
		client !== null &&
		slot !== null &&
		slot.assignable &&
		dayHasRoom &&
		justification.trim().length >= MIN_JUSTIFICATION_LENGTH &&
		!form.isPending &&
		policies.isSuccess &&
		stillToAccept.length === 0 &&
		!create.isPending

	function search(event: FormEvent) {
		event.preventDefault()
		if (!walkInLookupKind(lookupText)) {
			toast.error("Enter the client's full email address or mobile number")
			return
		}
		setLookup(lookupText.trim())
	}

	function resetAppointment() {
		setSlotId(null)
		setAnswers({})
		setFormErrors({})
		setAcceptedPolicyIds(new Set())
	}

	function setAnswer(fieldId: string, value: FormAnswerValue) {
		setAnswers(current => ({ ...current, [fieldId]: value }))
		setFormErrors(current => {
			if (!current[fieldId]) return current
			const rest = { ...current }
			delete rest[fieldId]
			return rest
		})
	}

	function setPolicyAccepted(policyId: number, accepted: boolean) {
		setAcceptedPolicyIds(current => {
			const next = new Set(current)
			if (accepted) next.add(policyId)
			else next.delete(policyId)
			return next
		})
	}

	/** The checked answers, null when some need fixing, undefined without a questionnaire. */
	function checkedForm(): BookingItemFormInput | null | undefined {
		if (!form.data) return undefined
		const result = checkFormAnswers(form.data.fields, answers)
		if (!result.ok) {
			setFormErrors(result.fieldErrors)
			return null
		}
		setFormErrors({})
		return { formTemplateId: form.data.formTemplateId, answers: result.answers }
	}

	async function confirm() {
		if (!client || !slot || !canCreate) return
		setProblem(null)
		const checked = checkedForm()
		if (checked === null) {
			toast.error("Some answers need fixing")
			return
		}
		const shownIds = new Set((policies.data ?? []).map(policy => policy.id))
		try {
			const created = await create.mutateAsync({
				clientId: client.id,
				scheduleSlotId: slot.id,
				justification: justification.trim(),
				...(checked ? { form: checked } : {}),
				acceptedPolicyDocumentIds: [...acceptedPolicyIds].filter(id => shownIds.has(id)),
				idempotencyKey,
			})
			setBooking(created)
		} catch (error) {
			setIdempotencyKey(newIdempotencyKey())
			setAcceptedPolicyIds(new Set())
			if (error instanceof BookingFormError) {
				if (error.formChanged) void queryClient.invalidateQueries({ queryKey: vipKeys.all })
				setFormErrors(error.fieldErrors)
			} else if (error instanceof BookingCheckoutError) {
				setSlotId(null)
			}
			void slots.refetch()
			setProblem(error instanceof Error ? error.message : "The VIP booking could not be created")
		}
	}

	function startOver() {
		setLookupText("")
		setLookup(null)
		setClient(null)
		setLocationId(null)
		setServiceId(null)
		setDate("")
		resetAppointment()
		setJustification("")
		setProblem(null)
		setBooking(null)
		setIdempotencyKey(newIdempotencyKey())
	}

	if (booking) {
		return (
			<section className="flex w-full max-w-4xl flex-col gap-6">
				<PageHeader
					icon={StarIcon}
					title="VIP booking"
					description="Book a designated person into any slot, regardless of capacity."
				/>
				<div className="flex flex-col gap-4" role="status">
					<h2 className="text-lg font-semibold">VIP booking created. It awaits payment.</h2>
					<div className="border-border flex flex-col items-center gap-4 rounded-lg border p-6 sm:flex-row sm:items-start">
						<div className="rounded-lg bg-white p-3">
							<QRCodeSVG
								value={booking.referenceNumber}
								size={160}
								title={`QR code for reference number ${booking.referenceNumber}`}
							/>
						</div>
						<div className="flex w-full flex-col gap-3">
							<div>
								<p className="text-muted-foreground text-sm">Reference Number</p>
								<p className="font-mono text-2xl font-semibold tracking-wide">
									{booking.referenceNumber}
								</p>
							</div>
							<div className="flex flex-wrap gap-2">
								<Badge variant="secondary">Pending payment</Badge>
								<Badge variant="outline">VIP</Badge>
							</div>
							<BookingFeeLines
								lines={feeLinesFromItems(booking.items)}
								totalCentavos={booking.totalCentavos}
							/>
							{booking.holdExpiresAt ? (
								<p className="text-sm">
									Payment is due by{" "}
									<span className="font-medium">
										{manilaTime(booking.holdExpiresAt)} on{" "}
										{dateLabel(manilaDateKey(booking.holdExpiresAt))}
									</span>
									, or the place is released. The client can pay online or at the cashier.
								</p>
							) : null}
						</div>
					</div>
					<div>
						<Button type="button" onClick={startOver}>
							New VIP booking
						</Button>
					</div>
				</div>
			</section>
		)
	}

	return (
		<section className="flex w-full max-w-4xl flex-col gap-6">
			<PageHeader
				icon={StarIcon}
				title="VIP booking"
				description="Book a designated person into any slot, regardless of capacity. The client still pays before being served."
			/>

			{forbidden ? <Problem message="Your account cannot create VIP bookings." /> : null}

			<section className="bg-card flex flex-col gap-3 rounded-xl border p-4" aria-label="Client">
				<h2 className="text-lg font-semibold">1. Client</h2>
				{client ? (
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div className="min-w-0">
							<p className="font-medium">{client.name}</p>
							<p className="text-muted-foreground text-sm">
								{clientEmailLabel(client.email)}
								{client.mobile ? ` · ${client.mobile}` : ""}
							</p>
						</div>
						<Button type="button" variant="outline" size="sm" onClick={startOver}>
							Change client
						</Button>
					</div>
				) : (
					<>
						<form onSubmit={search} className="flex flex-wrap items-end gap-3">
							<div className="flex min-w-0 flex-1 basis-64 flex-col gap-2">
								<Label htmlFor="vip-lookup">Client&apos;s email address or mobile number</Label>
								<Input
									id="vip-lookup"
									value={lookupText}
									onChange={event => setLookupText(event.target.value)}
									placeholder="juan@example.com or 0917 123 4567"
									autoComplete="off"
								/>
							</div>
							<Button type="submit" disabled={lookupQuery.isFetching}>
								<HugeiconsIcon icon={Search01Icon} strokeWidth={2} data-icon="inline-start" />
								{lookupQuery.isFetching ? "Searching…" : "Find client"}
							</Button>
						</form>
						{lookup === null ? null : lookupQuery.isPending ? (
							<p className="text-muted-foreground text-sm" role="status">
								Searching…
							</p>
						) : lookupQuery.isError ? (
							forbidden ? null : (
								<Problem
									message={lookupQuery.error.message}
									onRetry={() => void lookupQuery.refetch()}
								/>
							)
						) : (lookupQuery.data ?? []).length === 0 ? (
							<p className="text-sm">
								No client account has this email address or mobile number. A VIP booking needs an
								existing account; the client can register first.
							</p>
						) : (
							<div className="flex flex-col gap-2">
								{(lookupQuery.data ?? []).map(found => (
									<button
										key={found.id}
										type="button"
										className={choiceClassName}
										onClick={() => setClient(found)}
									>
										<span className="block font-medium">{found.name}</span>
										<span className="text-muted-foreground block text-sm">
											{clientEmailLabel(found.email)}
											{found.mobile ? ` · ${found.mobile}` : ""}
											{found.birthDate ? ` · born ${formatPolicyDate(found.birthDate)}` : ""}
										</span>
									</button>
								))}
							</div>
						)}
					</>
				)}
			</section>

			{client ? (
				<section
					className="bg-card flex flex-col gap-4 rounded-xl border p-4"
					aria-label="Appointment"
				>
					<h2 className="text-lg font-semibold">2. Service, location and time</h2>
					{loadingChoices ? (
						<p className="text-muted-foreground text-sm" role="status">
							Loading…
						</p>
					) : options.isError ? (
						<Problem message={options.error.message} onRetry={() => void options.refetch()} />
					) : options.data.locations.length === 0 || options.data.services.length === 0 ? (
						<p className="text-sm">
							No location or service is inside your scope. Ask an administrator to check your scope.
						</p>
					) : (
						<div className="grid gap-4 sm:grid-cols-3">
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="vip-location">Location</Label>
								<select
									id="vip-location"
									className={selectClassName}
									value={locationId ?? ""}
									onChange={event => {
										const nextId = event.target.value ? Number(event.target.value) : null
										const next = options.data?.locations.find(item => item.id === nextId) ?? null
										setLocationId(nextId)
										// Drop a Service the Scope does not allow at the new Location.
										if (
											serviceId !== null &&
											!vipServicesAt(options.data?.services ?? [], next).some(
												item => item.id === serviceId
											)
										) {
											setServiceId(null)
										}
										resetAppointment()
									}}
								>
									<option value="">Choose a location</option>
									{options.data.locations.map(item => (
										<option key={item.id} value={item.id}>
											{item.name}
										</option>
									))}
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="vip-service">Service</Label>
								<select
									id="vip-service"
									className={selectClassName}
									value={serviceId ?? ""}
									onChange={event => {
										setServiceId(event.target.value ? Number(event.target.value) : null)
										resetAppointment()
									}}
								>
									<option value="">Choose a service</option>
									{servicesHere.map(item => (
										<option key={item.id} value={item.id}>
											{item.name} ({pesos(item.feeCentavos)})
										</option>
									))}
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="vip-date">Date</Label>
								<Input
									id="vip-date"
									type="date"
									value={date}
									onChange={event => {
										setDate(event.target.value)
										setSlotId(null)
									}}
								/>
							</div>
						</div>
					)}

					{serviceId !== null && locationId !== null && validDate !== null ? (
						slots.isPending ? (
							<p className="text-muted-foreground text-sm" role="status">
								Loading slots…
							</p>
						) : slots.isError ? (
							<Problem message={slots.error.message} onRetry={() => void slots.refetch()} />
						) : slots.data ? (
							<div className="flex flex-col gap-3">
								<p
									className={
										dayHasRoom ? "text-muted-foreground text-sm" : "text-destructive text-sm"
									}
								>
									{vipUsageLabel(slots.data)}
								</p>
								{slots.data.outsideScope ? (
									<p className="text-destructive text-sm" role="alert">
										This service or location is outside your scope.
									</p>
								) : slots.data.slots.length === 0 ? (
									<p className="text-sm">
										No slots for this service here on this date. Create a slot in{" "}
										<Link href="/schedules" className="underline underline-offset-2">
											Schedules
										</Link>{" "}
										first, or choose another date.
									</p>
								) : (
									<div className="grid gap-2 sm:grid-cols-2">
										{slots.data.slots.map(item => (
											<button
												key={item.id}
												type="button"
												className={choiceClassName}
												aria-pressed={item.id === slotId}
												disabled={!item.assignable || !dayHasRoom}
												onClick={() => setSlotId(item.id)}
											>
												<span className="block font-medium">{slotTimeRange(item)}</span>
												<span className="text-muted-foreground block text-sm">
													{vipSlotLabel(item)} · {item.bookedCount}/{item.capacity} booked
												</span>
											</button>
										))}
									</div>
								)}
							</div>
						) : null
					) : null}
				</section>
			) : null}

			{client && slot && service && form.data ? (
				<section
					className="bg-card flex flex-col gap-4 rounded-xl border p-4"
					aria-label={`Questions for ${service.name}`}
				>
					<h2 className="text-lg font-semibold">3. Questions for {service.name}</h2>
					<p className="text-muted-foreground text-sm">Questions marked * are required.</p>
					<QuestionnaireFields
						form={form.data}
						values={answers}
						errors={formErrors}
						onChange={setAnswer}
						idPrefix="vip"
						uploadPath={VIP_FORM_UPLOAD_PATH}
					/>
				</section>
			) : null}

			{client && slot && service ? (
				<section
					className="bg-card flex flex-col gap-4 rounded-xl border p-4"
					aria-label="Justification and confirmation"
				>
					<h2 className="text-lg font-semibold">
						{form.data ? "4." : "3."} Justification and confirmation
					</h2>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="vip-justification">
							Justification (required, recorded in the audit log)
						</Label>
						<Textarea
							id="vip-justification"
							rows={3}
							maxLength={1000}
							value={justification}
							onChange={event => setJustification(event.target.value)}
							placeholder="Who the designated person is and on whose authority, for example the Director's memo."
						/>
						<p className="text-muted-foreground text-xs">
							At least {MIN_JUSTIFICATION_LENGTH} characters.
						</p>
					</div>
					<div className="border-border rounded-lg border p-4">
						<BookingFeeLines
							lines={[
								{
									key: slot.id,
									serviceName: service.name,
									detail: `${dateLabel(manilaDateKey(slot.startsAt))} · ${slotTimeRange(slot)}`,
									feeCentavos: service.feeCentavos,
								},
							]}
							totalCentavos={service.feeCentavos}
						/>
					</div>
					<BookingPolicies
						policies={policies.data ?? []}
						loading={policies.isPending}
						failed={policies.isError}
						onRetry={() => void policies.refetch()}
						accepted={acceptedPolicyIds}
						onAcceptedChange={setPolicyAccepted}
					/>
					{problem ? (
						<div
							className="border-destructive/30 bg-destructive/5 rounded-lg border p-4"
							role="alert"
						>
							<p className="text-sm font-medium">Nothing was booked.</p>
							<p className="text-muted-foreground mt-1 text-sm">{problem}</p>
						</div>
					) : null}
					<div className="flex justify-end">
						<Button type="button" disabled={!canCreate} onClick={() => void confirm()}>
							{create.isPending ? "Booking…" : "Create VIP booking"}
						</Button>
					</div>
				</section>
			) : null}
		</section>
	)
}

function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
	return (
		<div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4" role="alert">
			<p className="text-sm">{message}</p>
			{onRetry ? (
				<Button className="mt-3" variant="outline" onClick={onRetry}>
					Retry
				</Button>
			) : null}
		</div>
	)
}
