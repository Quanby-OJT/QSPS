"use client"

import { useState, type ChangeEvent, type FormEvent } from "react"
import type { Route } from "next"
import Link from "next/link"
import { Clock01Icon } from "@hugeicons/core-free-icons"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import {
	checkFormAnswers,
	type BookingItemFormInput,
	type ExpediteDate,
	type ExpediteRequest,
	type FormAnswerValue,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import {
	ActiveBookingError,
	BookingFormError,
	ExpediteDateError,
	useUploadFormFileMutation,
} from "@/features/bookings/api/bookings.hooks"
import {
	EXPEDITE_UPLOAD_PATH,
	expediteKeys,
	useExpediteDatesQuery,
	useExpediteFormQuery,
	useExpeditePoliciesQuery,
	useExpediteSettingsQuery,
	useMyExpediteRequestsQuery,
	useRequestExpediteMutation,
} from "@/features/bookings/api/expedite.hooks"
import { ActiveBookingNotice } from "@/features/bookings/components/active-booking-notice"
import { BookingPolicies } from "@/features/bookings/components/booking-policies"
import { ExpediteDatePicker } from "@/features/bookings/components/expedite-date-picker"
import {
	bookNormallyHref,
	canSendExpediteRequest,
	expediteDateHint,
	expediteStatusLabel,
	expediteStatusVariant,
	MIN_REASON_LENGTH,
} from "@/features/bookings/lib/expedite"
import { QuestionnaireFields } from "@/features/forms/components/questionnaire-fields"
import { useAvailableLocationsQuery } from "@/features/locations/api/locations.hooks"
import { formatPolicyDate, missingAcceptances } from "@/features/policies/lib/policy-documents"
import {
	dateLabel,
	manilaDateKey,
	manilaMonthOf,
	manilaTime,
	slotTimeRange,
} from "@/features/schedules/lib/calendar"
import { useAvailableServicesQuery } from "@/features/services/api/services.hooks"
import { feeInPesos } from "@/features/services/lib/fee"

const selectClassName =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-lg border px-3 text-sm focus-visible:ring-[3px]"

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
 * Expedite Booking request (BKG-6, TOR §VIII.2): a client asks for a date
 * that shows no open slot for a Service at a Location, with a reason and
 * optionally a travel document such as a flight ticket. BOQ staff approve it
 * by assigning a time, then the client pays as for any booking; or they
 * reject it with a reason. The client's requests are listed below the form.
 *
 * Hydration-safe: lists show their loading line on the server and on the
 * first client render.
 */
export function ExpediteRequestView() {
	const hydrated = useHydrated()
	const queryClient = useQueryClient()

	const settings = useExpediteSettingsQuery()
	const mine = useMyExpediteRequestsQuery()
	const locations = useAvailableLocationsQuery()
	const services = useAvailableServicesQuery()
	const upload = useUploadFormFileMutation(EXPEDITE_UPLOAD_PATH)
	const send = useRequestExpediteMutation()

	const [locationId, setLocationId] = useState<number | null>(null)
	const [serviceId, setServiceId] = useState<number | null>(null)
	const [requestedDate, setRequestedDate] = useState("")
	const [reason, setReason] = useState("")
	const [travelDocument, setTravelDocument] = useState<{
		fileKey: string
		fileName: string
	} | null>(null)
	const [answers, setAnswers] = useState<Record<string, FormAnswerValue>>({})
	const [formErrors, setFormErrors] = useState<Record<string, string>>({})
	const [acceptedPolicyIds, setAcceptedPolicyIds] = useState<ReadonlySet<number>>(() => new Set())
	const [problem, setProblem] = useState<string | null>(null)
	// RON-297: a refusal about the date itself, shown next to the date.
	const [dateProblem, setDateProblem] = useState<ExpediteDateError | null>(null)
	// RON-250: the client's active booking that stopped the request.
	const [activeBooking, setActiveBooking] = useState<ActiveBookingError | null>(null)
	const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
	const [month, setMonth] = useState(() => manilaMonthOf(new Date()))
	const [chosenDate, setChosenDate] = useState<ExpediteDate | null>(null)

	const form = useExpediteFormQuery(serviceId)
	const policies = useExpeditePoliciesQuery(serviceId)
	const stillToAccept = missingAcceptances(policies.data ?? [], acceptedPolicyIds)
	const service = services.data?.find(item => item.id === serviceId) ?? null
	const dates = useExpediteDatesQuery(serviceId, locationId, month)
	const thisMonth = hydrated ? manilaMonthOf(new Date()) : month
	const dateHint = chosenDate
		? expediteDateHint(chosenDate, {
				enabled: dates.data?.enabled ?? settings.data?.enabled ?? true,
				maxDaysAhead: dates.data?.maxDaysAhead ?? settings.data?.maxDaysAhead ?? 0,
			})
		: null
	const loadingChoices =
		!hydrated || locations.isPending || services.isPending || settings.isPending
	const forbidden = [settings.error, mine.error].some(
		error => error instanceof ApiError && error.status === 403
	)
	const ready = canSendExpediteRequest({
		serviceId,
		locationId,
		requestedDate,
		reason,
		uploading: upload.isPending,
	})

	function chooseDate(date: ExpediteDate | null) {
		setChosenDate(date)
		setRequestedDate(date?.date ?? "")
		setDateProblem(null)
	}

	function chooseLocation(id: number | null) {
		setLocationId(id)
		chooseDate(null)
	}

	function chooseService(id: number | null) {
		setServiceId(id)
		chooseDate(null)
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

	async function chooseDocument(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0]
		event.target.value = ""
		if (!file) return
		try {
			const stored = await upload.mutateAsync(file)
			setTravelDocument({ fileKey: stored.fileKey, fileName: stored.fileName })
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "The file could not be uploaded")
		}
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

	async function submit(event: FormEvent) {
		event.preventDefault()
		if (!ready || serviceId === null || locationId === null) return
		setProblem(null)
		setDateProblem(null)
		setActiveBooking(null)
		const checked = checkedForm()
		if (checked === null) {
			toast.error("Some answers need fixing")
			return
		}
		const shownIds = new Set((policies.data ?? []).map(policy => policy.id))
		try {
			const created = await send.mutateAsync({
				serviceId,
				locationId,
				requestedDate,
				reason: reason.trim(),
				travelDocument,
				...(checked ? { form: checked } : {}),
				acceptedPolicyDocumentIds: [...acceptedPolicyIds].filter(id => shownIds.has(id)),
				idempotencyKey,
			})
			toast.success(`Request ${created.referenceNumber} sent. BOQ will review it.`)
			setIdempotencyKey(newIdempotencyKey())
			chooseDate(null)
			setReason("")
			setTravelDocument(null)
			chooseService(null)
		} catch (error) {
			setIdempotencyKey(newIdempotencyKey())
			setAcceptedPolicyIds(new Set())
			if (error instanceof ExpediteDateError) {
				// RON-297: shown next to the date; the calendar may be out of date.
				setDateProblem(error)
				void dates.refetch()
				return
			}
			if (error instanceof ActiveBookingError) {
				setActiveBooking(error)
				return
			}
			if (error instanceof BookingFormError) {
				if (error.formChanged) void queryClient.invalidateQueries({ queryKey: expediteKeys.all })
				setFormErrors(error.fieldErrors)
			}
			setProblem(error instanceof Error ? error.message : "The request could not be sent")
		}
	}

	return (
		<section className="flex w-full max-w-3xl flex-col gap-6">
			<PageHeader
				icon={Clock01Icon}
				title="Expedite request"
				description="Need to be served on a date with no open slots, for example before an urgent trip? Ask BOQ here."
			/>

			{forbidden ? (
				<Problem message="Your account cannot request expedite bookings." />
			) : settings.data?.enabled === false ? (
				<Problem message="Expedite requests are not being accepted right now. Book one of the open slots instead." />
			) : (
				<form
					onSubmit={event => void submit(event)}
					className="bg-card flex flex-col gap-5 rounded-xl border p-4"
					aria-label="New expedite request"
					noValidate
				>
					<div>
						<h2 className="text-lg font-semibold">New request</h2>
						<p className="text-muted-foreground text-sm">
							Only for a date that shows no open slot. If a slot is open,{" "}
							<Link
								href={"/book" as Route}
								className="text-primary underline-offset-4 hover:underline"
							>
								book it normally
							</Link>
							. Nothing is reserved until BOQ approves your request.
						</p>
					</div>

					{loadingChoices ? (
						<p className="text-muted-foreground text-sm" role="status">
							Loading…
						</p>
					) : (
						<div className="grid gap-4 sm:grid-cols-2">
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="expedite-location">Location</Label>
								<select
									id="expedite-location"
									className={selectClassName}
									value={locationId ?? ""}
									onChange={event =>
										chooseLocation(event.target.value ? Number(event.target.value) : null)
									}
								>
									<option value="">Choose a location</option>
									{(locations.data ?? []).map(item => (
										<option key={item.id} value={item.id}>
											{item.name}
										</option>
									))}
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="expedite-service">Service</Label>
								<select
									id="expedite-service"
									className={selectClassName}
									value={serviceId ?? ""}
									onChange={event =>
										chooseService(event.target.value ? Number(event.target.value) : null)
									}
								>
									<option value="">Choose a service</option>
									{(services.data ?? []).map(item => (
										<option key={item.id} value={item.id}>
											{item.name} ({pesos(item.feeCentavos)})
										</option>
									))}
								</select>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="expedite-document">Travel document (optional)</Label>
								<Input
									id="expedite-document"
									type="file"
									accept="application/pdf,image/jpeg,image/png"
									disabled={upload.isPending}
									onChange={event => void chooseDocument(event)}
								/>
								<p className="text-muted-foreground text-xs" aria-live="polite">
									{upload.isPending
										? "Uploading…"
										: travelDocument
											? `Attached: ${travelDocument.fileName}`
											: "For example your flight ticket. PDF, JPG or PNG, up to 5 MB."}
								</p>
								{travelDocument ? (
									<div>
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={() => setTravelDocument(null)}
										>
											Remove document
										</Button>
									</div>
								) : null}
							</div>
							<fieldset
								className="flex flex-col gap-2 sm:col-span-2"
								aria-describedby="expedite-date-hint"
							>
								<legend className="mb-1.5 text-sm font-medium">Date you need</legend>
								{serviceId === null || locationId === null ? (
									<p className="text-muted-foreground text-sm">
										Choose a location and a service to see which dates are available.
									</p>
								) : (
									<ExpediteDatePicker
										month={month}
										onMonthChange={setMonth}
										minMonth={thisMonth}
										calendar={dates.data}
										loading={!hydrated || dates.isPending}
										error={dates.isError ? dates.error.message : null}
										onRetry={() => void dates.refetch()}
										value={requestedDate}
										onChange={chooseDate}
									/>
								)}
								<div id="expedite-date-hint" aria-live="polite">
									{dateProblem ? (
										<DateNotice
											tone="error"
											message={dateProblem.message}
											bookHref={
												dateProblem.openSlots && serviceId !== null && locationId !== null
													? bookNormallyHref(serviceId, locationId, requestedDate)
													: null
											}
										/>
									) : chosenDate && dateHint ? (
										<DateNotice
											tone={dateHint.tone}
											title={dateLabel(chosenDate.date)}
											message={dateHint.message}
											bookHref={
												dateHint.tone === "open" && serviceId !== null && locationId !== null
													? bookNormallyHref(serviceId, locationId, chosenDate.date)
													: null
											}
										/>
									) : null}
								</div>
							</fieldset>
							<div className="flex flex-col gap-1.5 sm:col-span-2">
								<Label htmlFor="expedite-reason">Why you need this date</Label>
								<Textarea
									id="expedite-reason"
									rows={3}
									maxLength={1000}
									value={reason}
									onChange={event => setReason(event.target.value)}
									placeholder="For example: flight to Lagos on 9 January; the vaccination certificate is required to board."
								/>
								<p className="text-muted-foreground text-xs">
									At least {MIN_REASON_LENGTH} characters.
								</p>
							</div>
						</div>
					)}

					{service && form.data ? (
						<section
							className="border-border flex flex-col gap-4 rounded-lg border p-4"
							aria-label={`Questions for ${service.name}`}
						>
							<h3 className="font-medium">Questions for {service.name}</h3>
							<p className="text-muted-foreground text-sm">Questions marked * are required.</p>
							<QuestionnaireFields
								form={form.data}
								values={answers}
								errors={formErrors}
								onChange={setAnswer}
								idPrefix="expedite"
								uploadPath={EXPEDITE_UPLOAD_PATH}
							/>
						</section>
					) : null}

					{service ? (
						<BookingPolicies
							policies={policies.data ?? []}
							loading={policies.isPending}
							failed={policies.isError}
							onRetry={() => void policies.refetch()}
							accepted={acceptedPolicyIds}
							onAcceptedChange={setPolicyAccepted}
						/>
					) : null}

					{activeBooking ? <ActiveBookingNotice error={activeBooking} /> : null}

					{problem ? (
						<div
							className="border-destructive/30 bg-destructive/5 rounded-lg border p-4"
							role="alert"
						>
							<p className="text-sm font-medium">Your request was not sent.</p>
							<p className="text-muted-foreground mt-1 text-sm">{problem}</p>
						</div>
					) : null}

					<div className="flex justify-end">
						<Button
							type="submit"
							disabled={
								!ready ||
								send.isPending ||
								form.isPending ||
								(service !== null && !policies.isSuccess) ||
								stillToAccept.length > 0
							}
						>
							{send.isPending ? "Sending…" : "Send request"}
						</Button>
					</div>
				</form>
			)}

			<div className="flex flex-col gap-3">
				<h2 className="text-lg font-semibold">Your requests</h2>
				{!hydrated || mine.isPending ? (
					<p className="text-muted-foreground text-sm" role="status">
						Loading your requests…
					</p>
				) : mine.isError ? (
					forbidden ? null : (
						<Problem message={mine.error.message} onRetry={() => void mine.refetch()} />
					)
				) : (mine.data ?? []).length === 0 ? (
					<p className="text-muted-foreground text-sm">You have not sent any expedite request.</p>
				) : (
					(mine.data ?? []).map(request => (
						<RequestCard key={request.bookingId} request={request} />
					))
				)}
			</div>
		</section>
	)
}

function RequestCard({ request }: { request: ExpediteRequest }) {
	return (
		<article className="bg-card flex flex-col gap-2 rounded-xl border p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="font-mono text-sm font-semibold">{request.referenceNumber}</p>
				<Badge variant={expediteStatusVariant(request.status)}>
					{expediteStatusLabel(request.status)}
				</Badge>
			</div>
			<p className="text-sm">
				<span className="font-medium">{request.serviceName}</span> at {request.locationName},
				requested for {formatPolicyDate(request.requestedDate)} · {pesos(request.feeCentavos)}
			</p>
			{request.travelDocumentName ? (
				<p className="text-muted-foreground text-xs">
					Travel document: {request.travelDocumentName}
				</p>
			) : null}
			{request.status === "rejected" && request.rejectionReason ? (
				<p className="text-sm">
					<span className="font-medium">Reason:</span> {request.rejectionReason}
				</p>
			) : null}
			{request.assignedSlot ? (
				<p className="text-sm">
					Your time: {dateLabel(manilaDateKey(request.assignedSlot.startsAt))},{" "}
					{slotTimeRange(request.assignedSlot)}
				</p>
			) : null}
			{request.status === "pending_payment" ? (
				<div className="flex flex-wrap items-center gap-3">
					{request.holdExpiresAt ? (
						<p className="text-sm">
							Pay by {manilaTime(request.holdExpiresAt)} on{" "}
							{dateLabel(manilaDateKey(request.holdExpiresAt))}, or the place is released.
						</p>
					) : null}
					<Link
						href={`/transactions/${request.bookingId}` as Route}
						className={buttonVariants({ size: "sm" })}
					>
						Pay now
					</Link>
				</div>
			) : null}
		</article>
	)
}

/**
 * RON-297: the line under the date picker. "open": the date can be booked
 * normally (with a button to do so); "ok": it can be requested; "blocked" or
 * "error": it cannot, or the API refused it.
 */
function DateNotice({
	tone,
	title,
	message,
	bookHref,
}: {
	tone: "ok" | "open" | "blocked" | "error"
	title?: string
	message: string
	bookHref: string | null
}) {
	const styles = {
		ok: "border-amber-300/60 bg-amber-50 dark:bg-amber-950/30",
		open: "border-emerald-300/60 bg-emerald-50 dark:bg-emerald-950/30",
		blocked: "border-border bg-muted/40",
		error: "border-destructive/30 bg-destructive/5",
	}
	return (
		<div
			className={`rounded-lg border p-3 ${styles[tone]}`}
			role={tone === "error" || tone === "open" ? "alert" : "status"}
		>
			{title ? <p className="text-sm font-medium">{title}</p> : null}
			<p className="text-sm">{message}</p>
			{bookHref ? (
				<Link href={bookHref as Route} className={`${buttonVariants({ size: "sm" })} mt-2`}>
					Book this date normally
				</Link>
			) : null}
		</div>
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
