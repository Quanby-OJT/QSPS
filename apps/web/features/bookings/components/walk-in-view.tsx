"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Search01Icon, UserGroupIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { QRCodeSVG } from "qrcode.react"
import { toast } from "sonner"

import {
	checkFormAnswers,
	cleanMobileInput,
	type Booking,
	type BookingItemFormInput,
	type CreateWalkInClientInput,
	type FormAnswerValue,
	type WalkInClient,
	type WalkInSlot,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { GenderSelect, NationalitySelect } from "@/core/components/profile-choice-fields"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { PRIVACY_NOTICE_TEXT } from "@/features/auth/privacy-notice/lib/privacy-notice"
import { BookingCheckoutError, BookingFormError } from "@/features/bookings/api/bookings.hooks"
import {
	fetchWalkInForm,
	fetchWalkInPolicies,
	fetchWalkInSlots,
	useAddWalkInClientEmailMutation,
	useCreateWalkInBookingMutation,
	useCreateWalkInClientMutation,
	useWalkInClientLookupQuery,
	useWalkInFormQuery,
	useWalkInPoliciesQuery,
	useWalkInSlotsQuery,
	WALK_IN_FORM_UPLOAD_PATH,
	WalkInDuplicateClientError,
	walkInKeys,
} from "@/features/bookings/api/walk-in.hooks"
import {
	BookingFeeLines,
	feeLinesFromItems,
} from "@/features/bookings/components/booking-fee-lines"
import { BookingPolicies } from "@/features/bookings/components/booking-policies"
import {
	canChooseWalkInSlot,
	checkWalkInClientDraft,
	clientEmailLabel,
	draftFromLookup,
	EMPTY_WALK_IN_CLIENT,
	placesLeftLabel,
	walkInLookupKind,
	type WalkInClientDraft,
	type WalkInDraftErrors,
} from "@/features/bookings/lib/walk-in"
import { QuestionnaireFields } from "@/features/forms/components/questionnaire-fields"
import { formatPolicyDate, missingAcceptances } from "@/features/policies/lib/policy-documents"
import {
	createOfflineOperationMeta,
	offlineMutationKeys,
	stampOfflineVariables,
	type OfflineWalkInVariables,
} from "@/features/processing/api/offline-mutations"
import {
	OFFLINE_PERMISSION_EXPLANATION,
	OfflineBanner,
} from "@/features/processing/components/offline-banner"
import { PendingOperationsPanel } from "@/features/processing/components/pending-operations-panel"
import { useOnlineStatus } from "@/features/pwa/lib/use-online-status"
import {
	dateLabel,
	manilaDateKey,
	manilaTime,
	slotTimeRange,
} from "@/features/schedules/lib/calendar"
import { useAvailableServicesQuery } from "@/features/services/api/services.hooks"
import { feeInPesos } from "@/features/services/lib/fee"

const STEPS = ["Client", "Service", "Time", "Questions", "Review", "Done"] as const
const STEP_CLIENT = 0
const STEP_SERVICE = 1
const STEP_SLOT = 2
const STEP_QUESTIONS = 3
const STEP_REVIEW = 4
const STEP_DONE = 5

const choiceClassName =
	"border-border hover:bg-muted/60 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-primary/5 w-full rounded-lg border p-4 text-left outline-none transition-colors focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60"

type DraftErrors = WalkInDraftErrors
type DraftTextField = Exclude<keyof WalkInClientDraft, "privacyAccepted">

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
 * Walk-in encoding (PRC-2, Annex A, OFF-1).
 */
export function WalkInView({ canUseOffline = false }: { canUseOffline?: boolean }) {
	const hydrated = useHydrated()
	const queryClient = useQueryClient()
	const isOnline = useOnlineStatus()
	const offlineBlocked = !isOnline && !canUseOffline

	const [step, setStep] = useState(STEP_CLIENT)
	const [lookupText, setLookupText] = useState("")
	const [lookup, setLookup] = useState<string | null>(null)
	const [creating, setCreating] = useState(false)
	const [draft, setDraft] = useState<WalkInClientDraft>(EMPTY_WALK_IN_CLIENT)
	const [draftErrors, setDraftErrors] = useState<DraftErrors>({})
	const [client, setClient] = useState<WalkInClient | null>(null)
	const [pendingOfflineClient, setPendingOfflineClient] = useState<CreateWalkInClientInput | null>(
		null
	)
	const [serviceId, setServiceId] = useState<number | null>(null)
	const [slot, setSlot] = useState<WalkInSlot | null>(null)
	const [answers, setAnswers] = useState<Record<string, FormAnswerValue>>({})
	const [formErrors, setFormErrors] = useState<Record<string, string>>({})
	const [formProblem, setFormProblem] = useState<string | null>(null)
	const [acceptedPolicyIds, setAcceptedPolicyIds] = useState<ReadonlySet<number>>(() => new Set())
	const [booking, setBooking] = useState<Booking | null>(null)
	const [offlineReceiptId, setOfflineReceiptId] = useState<string | null>(null)
	const [clientKey, setClientKey] = useState(newIdempotencyKey)
	const [bookingKey, setBookingKey] = useState(newIdempotencyKey)

	const lookupQuery = useWalkInClientLookupQuery(isOnline ? lookup : null)
	const createClient = useCreateWalkInClientMutation()
	const services = useAvailableServicesQuery()
	const slots = useWalkInSlotsQuery(step >= STEP_SLOT && step < STEP_DONE ? serviceId : null)
	const form = useWalkInFormQuery(step >= STEP_SLOT && step < STEP_DONE ? serviceId : null)
	const policies = useWalkInPoliciesQuery(step === STEP_REVIEW ? serviceId : null)
	const createBooking = useCreateWalkInBookingMutation()
	const offlineWalkIn = useMutation<Booking, Error, OfflineWalkInVariables>({
		mutationKey: offlineMutationKeys.walkInCreate,
	})

	// Prefetch today's slots, active form templates, and policies per available
	// service while online so walk-in encoding remains usable offline (OFF-1).
	useEffect(() => {
		if (!isOnline || !canUseOffline || !services.data) return
		for (const item of services.data) {
			void queryClient.prefetchQuery({
				queryKey: walkInKeys.slots(item.id),
				queryFn: () => fetchWalkInSlots(item.id),
			})
			void queryClient.prefetchQuery({
				queryKey: walkInKeys.form(item.id),
				queryFn: () => fetchWalkInForm(item.id),
			})
			void queryClient.prefetchQuery({
				queryKey: walkInKeys.policies(item.id),
				queryFn: () => fetchWalkInPolicies(item.id),
			})
		}
	}, [isOnline, canUseOffline, services.data, queryClient])

	const service = services.data?.find(item => item.id === serviceId) ?? null
	const servicesLoading = !hydrated || (services.isPending && !services.data)
	const location = slots.data?.location ?? null
	const stillToAccept = missingAcceptances(policies.data ?? [], acceptedPolicyIds)
	const forbidden = [lookupQuery.error, slots.error].some(
		error => error instanceof ApiError && error.status === 403
	)

	function search(event: FormEvent) {
		event.preventDefault()
		if (offlineBlocked) return
		if (!walkInLookupKind(lookupText)) {
			toast.error("Enter the client's full email address or mobile number")
			return
		}
		if (!isOnline) {
			startCreating()
			return
		}
		setCreating(false)
		setLookup(lookupText.trim())
	}

	function chooseClient(chosen: WalkInClient) {
		setClient(chosen)
		setPendingOfflineClient(null)
		setCreating(false)
		setStep(STEP_SERVICE)
	}

	function startCreating() {
		if (offlineBlocked) return
		setDraft(draftFromLookup(lookupText))
		setDraftErrors({})
		setCreating(true)
	}

	function setDraftField(field: DraftTextField, value: string) {
		setDraft(current => ({ ...current, [field]: value }))
		setDraftErrors(current => ({ ...current, [field]: undefined }))
	}

	function setPrivacyAccepted(accepted: boolean) {
		setDraft(current => ({ ...current, privacyAccepted: accepted }))
		setDraftErrors(current => ({ ...current, privacyAccepted: undefined }))
	}

	async function submitNewClient(event: FormEvent) {
		event.preventDefault()
		if (offlineBlocked) return
		const checked = checkWalkInClientDraft(draft)
		if (!checked.ok) {
			setDraftErrors(checked.errors)
			return
		}
		const input = checked.input

		if (!isOnline && canUseOffline) {
			setPendingOfflineClient(input)
			setClient({
				id: `offline-client-${crypto.randomUUID()}`,
				name: input.name,
				email: input.email ?? null,
				mobile: input.mobile ?? null,
				birthDate: input.birthDate,
				nationality: input.nationality,
				gender: input.gender,
				invitationPending: Boolean(input.email),
			})
			setCreating(false)
			setStep(STEP_SERVICE)
			toast.success("Client details captured offline. Continue selecting service and schedule.")
			return
		}

		try {
			const created = await createClient.mutateAsync({ ...input, idempotencyKey: clientKey })
			setClientKey(newIdempotencyKey())
			toast.success(
				created.email
					? `Account created. ${created.email} was sent an invitation to set a password.`
					: "Account created. No email was sent: add the client's email address when they have one."
			)
			chooseClient(created)
		} catch (error) {
			setClientKey(newIdempotencyKey())
			if (error instanceof WalkInDuplicateClientError) {
				toast.error(error.message)
				const matched =
					error.matchedBy === "mobile" && input.mobile
						? input.mobile
						: (input.email ?? input.mobile ?? "")
				setCreating(false)
				setLookupText(matched)
				setLookup(matched)
				return
			}
			toast.error(error instanceof Error ? error.message : "Could not create the account")
		}
	}

	function chooseService(id: number) {
		if (offlineBlocked) return
		if (id !== serviceId) {
			setSlot(null)
			setAnswers({})
			setFormErrors({})
			setAcceptedPolicyIds(new Set())
		}
		setServiceId(id)
		setStep(STEP_SLOT)
	}

	function continueFromSlot() {
		if (!slot || offlineBlocked) return
		setFormProblem(null)
		setStep(form.data ? STEP_QUESTIONS : STEP_REVIEW)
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

	function continueFromQuestions() {
		if (offlineBlocked) return
		if (checkedForm() === null) {
			toast.error("Some answers need fixing")
			return
		}
		setStep(STEP_REVIEW)
	}

	function setPolicyAccepted(policyId: number, accepted: boolean) {
		setAcceptedPolicyIds(current => {
			const next = new Set(current)
			if (accepted) next.add(policyId)
			else next.delete(policyId)
			return next
		})
	}

	async function confirm() {
		if (!client || !slot || !service || offlineBlocked) return
		const checked = checkedForm()
		if (checked === null) {
			setStep(STEP_QUESTIONS)
			return
		}

		const shownIds = new Set((policies.data ?? []).map(policy => policy.id))
		const acceptedIds = [...acceptedPolicyIds].filter(id => shownIds.has(id))

		if (!isOnline && canUseOffline) {
			const op = createOfflineOperationMeta(`${client.name} · ${service.name}`)
			const queuedVars = stampOfflineVariables({
				op,
				existingClientId: pendingOfflineClient ? null : client.id,
				newClient: pendingOfflineClient,
				booking: {
					serviceName: service.name,
					scheduleSlotId: slot.id,
					slotLabel: slotTimeRange(slot),
					...(checked ? { form: checked } : {}),
					acceptedPolicyDocumentIds: acceptedIds,
				},
			})

			void offlineWalkIn.mutateAsync(queuedVars).catch(() => {})
			setOfflineReceiptId(op.clientOpId)
			setStep(STEP_DONE)
			toast.success(`Walk-in saved offline (ID: ${op.clientOpId})`)
			return
		}

		try {
			const created = await createBooking.mutateAsync({
				clientId: client.id,
				items: [{ scheduleSlotId: slot.id, ...(checked ? { form: checked } : {}) }],
				acceptedPolicyDocumentIds: acceptedIds,
				idempotencyKey: bookingKey,
			})
			setOfflineReceiptId(null)
			setBooking(created)
			setStep(STEP_DONE)
		} catch (error) {
			const message = error instanceof Error ? error.message : "Could not complete the booking"
			toast.error(message)
			setBookingKey(newIdempotencyKey())
			setAcceptedPolicyIds(new Set())
			if (error instanceof BookingFormError) {
				if (error.formChanged) void queryClient.invalidateQueries({ queryKey: walkInKeys.all })
				setFormErrors(error.fieldErrors)
				setFormProblem(message)
				setStep(STEP_QUESTIONS)
			} else if (error instanceof BookingCheckoutError) {
				setSlot(null)
				void slots.refetch()
				setStep(STEP_SLOT)
			}
		}
	}

	function startOver() {
		setStep(STEP_CLIENT)
		setLookupText("")
		setLookup(null)
		setCreating(false)
		setDraft(EMPTY_WALK_IN_CLIENT)
		setDraftErrors({})
		setClient(null)
		setPendingOfflineClient(null)
		setServiceId(null)
		setSlot(null)
		setAnswers({})
		setFormErrors({})
		setFormProblem(null)
		setAcceptedPolicyIds(new Set())
		setBooking(null)
		setOfflineReceiptId(null)
		setBookingKey(newIdempotencyKey())
	}

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				icon={UserGroupIcon}
				title="Walk-in"
				description="Encode a client who came to the office and book them into today's schedule. They pay at the cashier."
			/>

			<OfflineBanner canUseOffline={canUseOffline} />
			<PendingOperationsPanel />

			{offlineBlocked ? <Problem message={OFFLINE_PERMISSION_EXPLANATION} /> : null}

			<ol className="flex flex-wrap gap-2 text-sm" aria-label="Steps">
				{STEPS.map((label, index) => (
					<li key={label}>
						<Badge
							variant={index === step ? "default" : index < step ? "secondary" : "outline"}
							aria-current={index === step ? "step" : undefined}
						>
							{index + 1}. {label}
						</Badge>
					</li>
				))}
			</ol>

			{forbidden ? (
				<Problem message="Your account cannot encode walk-ins. Ask an administrator for the Processing Officer role." />
			) : null}

			{client && step > STEP_CLIENT && step < STEP_DONE ? (
				<div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
					<div className="min-w-0">
						<p className="font-medium">{client.name}</p>
						<p className="text-muted-foreground text-sm">
							{clientEmailLabel(client.email)}
							{client.mobile ? ` · ${client.mobile}` : ""}
						</p>
					</div>
					<div className="flex items-center gap-2">
						{client.invitationPending && client.email ? (
							<Badge variant="outline">Invitation sent</Badge>
						) : null}
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={offlineBlocked}
							onClick={startOver}
						>
							Change client
						</Button>
					</div>
					{client.email === null && !pendingOfflineClient && isOnline ? (
						<AddClientEmail clientId={client.id} onAdded={updated => setClient(updated)} />
					) : null}
				</div>
			) : null}

			{step === STEP_CLIENT ? (
				<div className="flex flex-col gap-4">
					<form
						onSubmit={search}
						className="bg-card flex flex-wrap items-end gap-3 rounded-xl border p-4"
					>
						<div className="flex min-w-0 flex-1 basis-64 flex-col gap-2">
							<Label htmlFor="walk-in-lookup">Client&apos;s email address or mobile number</Label>
							<Input
								id="walk-in-lookup"
								value={lookupText}
								onChange={event => setLookupText(event.target.value)}
								placeholder="juan@example.com or 0917 123 4567"
								autoComplete="off"
								autoFocus
								disabled={offlineBlocked}
							/>
						</div>
						<Button type="submit" disabled={offlineBlocked || lookupQuery.isFetching}>
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} data-icon="inline-start" />
							{lookupQuery.isFetching ? "Searching…" : "Find client"}
						</Button>
						{!isOnline && canUseOffline && !creating ? (
							<Button type="button" variant="outline" onClick={startCreating}>
								New offline client
							</Button>
						) : null}
					</form>

					{!isOnline && canUseOffline && !creating ? (
						<p className="text-muted-foreground text-sm">
							Client lookup requires a connection. Encode the new client&apos;s details directly
							while offline.
						</p>
					) : null}

					{isOnline && lookup !== null && !creating ? (
						lookupQuery.isPending ? (
							<p className="text-muted-foreground text-sm" role="status">
								Searching…
							</p>
						) : lookupQuery.isError ? (
							<Problem
								message={lookupQuery.error.message}
								onRetry={() => void lookupQuery.refetch()}
							/>
						) : (lookupQuery.data ?? []).length === 0 ? (
							<div className="flex flex-col gap-3 rounded-xl border p-4">
								<p className="text-sm">
									No client account has this email address or mobile number.
								</p>
								<div>
									<Button type="button" onClick={startCreating}>
										Create the client&apos;s account
									</Button>
								</div>
							</div>
						) : (
							<div className="flex flex-col gap-2">
								{(lookupQuery.data ?? []).map(found => (
									<button
										key={found.id}
										type="button"
										className={choiceClassName}
										onClick={() => chooseClient(found)}
									>
										<span className="flex flex-wrap items-center justify-between gap-2">
											<span className="font-medium">{found.name}</span>
											{found.invitationPending ? (
												<Badge variant="outline">Has not set a password yet</Badge>
											) : null}
										</span>
										<span className="text-muted-foreground block text-sm">
											{clientEmailLabel(found.email)}
											{found.mobile ? ` · ${found.mobile}` : ""}
											{found.birthDate ? ` · born ${formatPolicyDate(found.birthDate)}` : ""}
										</span>
									</button>
								))}
								<p className="text-muted-foreground text-sm">
									Check the client&apos;s ID before selecting their account.
								</p>
							</div>
						)
					) : null}

					{creating ? (
						<form
							onSubmit={event => void submitNewClient(event)}
							className="bg-card flex flex-col gap-4 rounded-xl border p-4"
							aria-label="New client account"
							noValidate
						>
							<div>
								<h2 className="text-lg font-semibold">New client account</h2>
								<p className="text-muted-foreground text-sm">
									Copy the details from the client&apos;s ID. The client is emailed a link to set
									their own password; you never set it. A client with no email address needs a
									mobile number; they get no email until one is added.
								</p>
							</div>
							<div className="grid gap-4 sm:grid-cols-2">
								<DraftField
									id="name"
									label="Full name"
									draft={draft}
									errors={draftErrors}
									onChange={setDraftField}
									disabled={offlineBlocked}
									autoComplete="off"
								/>
								<DraftField
									id="email"
									label="Email address (optional)"
									type="email"
									draft={draft}
									errors={draftErrors}
									onChange={setDraftField}
									disabled={offlineBlocked}
									hint="The invitation goes here. Leave empty if the client has none."
								/>
								<DraftField
									id="mobile"
									label="Mobile number"
									type="tel"
									draft={draft}
									errors={draftErrors}
									onChange={setDraftField}
									disabled={offlineBlocked}
									hint="Required when the client has no email address."
								/>
								<DraftField
									id="birthDate"
									label="Birth date"
									type="date"
									draft={draft}
									errors={draftErrors}
									onChange={setDraftField}
									disabled={offlineBlocked}
								/>
								<DraftField
									id="nationality"
									choice="nationality"
									label="Nationality"
									draft={draft}
									errors={draftErrors}
									onChange={setDraftField}
									disabled={offlineBlocked}
								/>
								<DraftField
									id="gender"
									choice="gender"
									label="Gender"
									draft={draft}
									errors={draftErrors}
									onChange={setDraftField}
									disabled={offlineBlocked}
								/>
							</div>
							<div className="flex flex-col gap-2">
								<p
									id="walk-in-privacy-notice"
									className="bg-muted rounded-lg p-3 text-xs leading-relaxed"
								>
									{PRIVACY_NOTICE_TEXT}
								</p>
								<div className="flex items-start gap-3">
									<input
										id="walk-in-client-privacyAccepted"
										type="checkbox"
										className="accent-primary mt-1 size-4 shrink-0"
										checked={draft.privacyAccepted}
										disabled={offlineBlocked}
										onChange={event => setPrivacyAccepted(event.target.checked)}
										aria-describedby={
											draftErrors.privacyAccepted
												? "walk-in-privacy-notice walk-in-client-privacyAccepted-error"
												: "walk-in-privacy-notice"
										}
										aria-invalid={draftErrors.privacyAccepted ? true : undefined}
										required
									/>
									<Label htmlFor="walk-in-client-privacyAccepted" className="leading-snug">
										Client accepted the Privacy Notice
									</Label>
								</div>
								{draftErrors.privacyAccepted ? (
									<p id="walk-in-client-privacyAccepted-error" className="text-destructive text-sm">
										{draftErrors.privacyAccepted}
									</p>
								) : (
									<p className="text-muted-foreground text-xs">
										Let the client read the notice above. Tick this only after they accept it.
									</p>
								)}
							</div>
							<div className="flex justify-between gap-2">
								<Button type="button" variant="outline" onClick={() => setCreating(false)}>
									Cancel
								</Button>
								<Button
									type="submit"
									disabled={offlineBlocked || createClient.isPending || !draft.privacyAccepted}
								>
									{createClient.isPending ? "Creating…" : "Create account and continue"}
								</Button>
							</div>
						</form>
					) : null}
				</div>
			) : null}

			{step === STEP_SERVICE ? (
				<div className="flex flex-col gap-3">
					<h2 className="text-lg font-semibold">Choose the service</h2>
					{servicesLoading ? (
						<p className="text-muted-foreground text-sm" role="status">
							Loading services…
						</p>
					) : services.isError && !services.data ? (
						<Problem
							message="The services could not be loaded."
							onRetry={() => void services.refetch()}
						/>
					) : (
						<div className="grid gap-2 sm:grid-cols-2">
							{(services.data ?? []).map(item => (
								<button
									key={item.id}
									type="button"
									className={choiceClassName}
									disabled={offlineBlocked}
									aria-pressed={item.id === serviceId}
									onClick={() => chooseService(item.id)}
								>
									<span className="block font-medium">{item.name}</span>
									<span className="text-muted-foreground block text-sm">
										{item.categoryName} · {pesos(item.feeCentavos)}
									</span>
								</button>
							))}
						</div>
					)}
					<Actions onBack={() => setStep(STEP_CLIENT)} />
				</div>
			) : null}

			{step === STEP_SLOT && service ? (
				<div className="flex flex-col gap-3">
					<h2 className="text-lg font-semibold">Choose today&apos;s slot</h2>
					{slots.isPending && !slots.data ? (
						<p className="text-muted-foreground text-sm" role="status">
							Loading today&apos;s slots…
						</p>
					) : slots.isError && !slots.data ? (
						<Problem message={slots.error.message} onRetry={() => void slots.refetch()} />
					) : !location ? (
						<Problem message="Your account has no Location, so walk-ins cannot be booked. Ask an administrator to give you one." />
					) : (
						<>
							<p className="text-muted-foreground text-sm">
								{service.name} at {location.name}, {dateLabel(slots.data?.date ?? "")}.
							</p>
							{(slots.data?.slots ?? []).length === 0 ? (
								<p className="text-sm">
									There are no more slots for this service here today. Choose another service, or
									ask the client to book online for another day.
								</p>
							) : (
								<div className="grid gap-2 sm:grid-cols-2">
									{(slots.data?.slots ?? []).map(item => (
										<button
											key={item.id}
											type="button"
											className={choiceClassName}
											aria-pressed={item.id === slot?.id}
											disabled={offlineBlocked || !canChooseWalkInSlot(item)}
											onClick={() => setSlot(item)}
										>
											<span className="flex flex-wrap items-center justify-between gap-2">
												<span className="font-medium">{slotTimeRange(item)}</span>
												{item.inProgress ? <Badge variant="secondary">In progress</Badge> : null}
											</span>
											<span className="text-muted-foreground block text-sm">
												{placesLeftLabel(item)}
											</span>
										</button>
									))}
								</div>
							)}
						</>
					)}
					<Actions
						onBack={() => setStep(STEP_SERVICE)}
						onNext={continueFromSlot}
						nextDisabled={
							offlineBlocked ||
							!slot ||
							(form.isPending && form.data === undefined) ||
							(form.isError && form.data === undefined)
						}
					/>
					{form.isError && form.data === undefined ? (
						<Problem
							message="The questionnaire could not be loaded."
							onRetry={() => void form.refetch()}
						/>
					) : null}
				</div>
			) : null}

			{step === STEP_QUESTIONS && service && form.data ? (
				<div className="flex flex-col gap-4">
					<h2 className="text-lg font-semibold">Answer the questions with the client</h2>
					<p className="text-muted-foreground text-sm">Questions marked * are required.</p>
					{formProblem ? (
						<div
							className="border-destructive/30 bg-destructive/5 rounded-lg border p-4"
							role="alert"
						>
							<p className="text-sm font-medium">Nothing was booked yet.</p>
							<p className="text-muted-foreground mt-1 text-sm">{formProblem}</p>
						</div>
					) : null}
					<section
						className="border-border flex flex-col gap-4 rounded-lg border p-4"
						aria-label={`Questions for ${service.name}`}
					>
						<h3 className="font-medium">{service.name}</h3>
						<QuestionnaireFields
							form={form.data}
							values={answers}
							errors={formErrors}
							onChange={setAnswer}
							idPrefix="walk-in"
							uploadPath={WALK_IN_FORM_UPLOAD_PATH}
						/>
					</section>
					<Actions
						onBack={() => setStep(STEP_SLOT)}
						onNext={continueFromQuestions}
						nextLabel="Review"
						nextDisabled={offlineBlocked}
					/>
				</div>
			) : null}

			{step === STEP_REVIEW && service && slot && location && client ? (
				<div className="flex flex-col gap-3">
					<h2 className="text-lg font-semibold">Review with the client</h2>
					<div className="border-border rounded-lg border p-4">
						<BookingFeeLines
							lines={[
								{
									key: slot.id,
									serviceName: service.name,
									detail: `${location.name} · today · ${slotTimeRange(slot)}`,
									feeCentavos: service.feeCentavos,
								},
							]}
							totalCentavos={service.feeCentavos}
						/>
					</div>
					<p className="text-muted-foreground text-sm">
						Let the client read the terms below. Tick each one only after the client accepts it.
					</p>
					<BookingPolicies
						policies={policies.data ?? []}
						loading={policies.isPending && !policies.data}
						failed={policies.isError && !policies.data}
						onRetry={() => void policies.refetch()}
						accepted={acceptedPolicyIds}
						onAcceptedChange={setPolicyAccepted}
					/>
					<Actions
						onBack={() => setStep(form.data ? STEP_QUESTIONS : STEP_SLOT)}
						onNext={() => void confirm()}
						nextLabel={
							createBooking.isPending
								? "Booking…"
								: !isOnline
									? "Save walk-in offline"
									: "Confirm booking"
						}
						nextDisabled={
							offlineBlocked ||
							createBooking.isPending ||
							(!policies.data && !policies.isSuccess) ||
							stillToAccept.length > 0
						}
					/>
				</div>
			) : null}

			{step === STEP_DONE && (booking || offlineReceiptId) ? (
				<div className="flex flex-col gap-4" role="status">
					<h2 className="text-lg font-semibold">
						{offlineReceiptId
							? "Saved offline. Queued on this device."
							: "Booked. Send the client to the cashier."}
					</h2>
					{offlineReceiptId ? (
						<div className="border-border flex flex-col gap-2 rounded-lg border p-6">
							<p className="text-muted-foreground text-sm">Client Operation ID</p>
							<p className="font-mono text-lg font-semibold">{offlineReceiptId}</p>
							<p className="text-muted-foreground text-sm">
								This walk-in entry is encrypted on this device and listed in your pending offline
								entries until internet connectivity returns.
							</p>
						</div>
					) : booking ? (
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
									<Badge variant="outline">Walk-in</Badge>
								</div>
								<BookingFeeLines
									lines={feeLinesFromItems(booking.items)}
									totalCentavos={booking.totalCentavos}
								/>
								{booking.holdExpiresAt ? (
									<p className="text-sm">
										The cashier must collect the payment by{" "}
										<span className="font-medium">
											{manilaTime(booking.holdExpiresAt)} on{" "}
											{dateLabel(manilaDateKey(booking.holdExpiresAt))}
										</span>
										, or the place is released.
									</p>
								) : null}
							</div>
						</div>
					) : null}
					<div>
						<Button type="button" onClick={startOver}>
							Next walk-in
						</Button>
					</div>
				</div>
			) : null}
		</section>
	)
}

function DraftField({
	id,
	label,
	type = "text",
	draft,
	errors,
	onChange,
	hint,
	disabled,
	autoComplete = "off",
	choice,
}: {
	id: DraftTextField
	label: string
	type?: "text" | "email" | "tel" | "date"
	draft: WalkInClientDraft
	errors: DraftErrors
	onChange: (field: DraftTextField, value: string) => void
	hint?: string
	disabled?: boolean
	autoComplete?: string
	/** Shows a dropdown instead of a text box. */
	choice?: "nationality" | "gender"
}) {
	const inputId = `walk-in-client-${id}`
	const error = errors[id]
	return (
		<div className="flex flex-col gap-1.5">
			<Label htmlFor={inputId}>{label}</Label>
			{choice === "nationality" ? (
				<NationalitySelect
					id={inputId}
					value={draft[id]}
					onChange={value => onChange(id, value)}
					disabled={disabled}
					invalid={Boolean(error)}
					describedBy={error ? `${inputId}-error` : undefined}
				/>
			) : choice === "gender" ? (
				<GenderSelect
					id={inputId}
					value={draft[id]}
					onChange={value => onChange(id, value)}
					disabled={disabled}
					invalid={Boolean(error)}
					describedBy={error ? `${inputId}-error` : undefined}
				/>
			) : (
				<Input
					id={inputId}
					type={type}
					value={draft[id]}
					disabled={disabled}
					autoComplete={autoComplete}
					inputMode={id === "mobile" ? "tel" : undefined}
					maxLength={id === "mobile" ? 20 : undefined}
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? `${inputId}-error` : undefined}
					onChange={event =>
						onChange(
							id,
							id === "mobile" ? cleanMobileInput(event.target.value) : event.target.value
						)
					}
				/>
			)}
			{hint && !error ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
			{error ? (
				<p id={`${inputId}-error`} className="text-destructive text-sm">
					{error}
				</p>
			) : null}
		</div>
	)
}

function AddClientEmail({
	clientId,
	onAdded,
}: {
	clientId: string
	onAdded: (client: WalkInClient) => void
}) {
	const [email, setEmail] = useState("")
	const [error, setError] = useState<string | null>(null)
	const addEmail = useAddWalkInClientEmailMutation()

	async function submit(event: FormEvent) {
		event.preventDefault()
		const value = email.trim().toLowerCase()
		if (walkInLookupKind(value) !== "email") {
			setError("Enter a valid email address")
			return
		}
		try {
			const updated = await addEmail.mutateAsync({ clientId, email: value })
			setEmail("")
			setError(null)
			toast.success(
				updated.invitationPending
					? `Email added. ${value} was sent an invitation to set a password.`
					: "Email added."
			)
			onAdded(updated)
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : "Could not add the email address")
		}
	}

	return (
		<form
			onSubmit={event => void submit(event)}
			className="flex w-full flex-wrap items-end gap-3 border-t pt-3"
			aria-label="Add the client's email address"
			noValidate
		>
			<div className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
				<Label htmlFor="walk-in-add-email">Add the client&apos;s email address</Label>
				<Input
					id="walk-in-add-email"
					type="email"
					value={email}
					autoComplete="off"
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? "walk-in-add-email-error" : undefined}
					onChange={event => {
						setEmail(event.target.value)
						setError(null)
					}}
				/>
				{error ? (
					<p id="walk-in-add-email-error" className="text-destructive text-sm">
						{error}
					</p>
				) : (
					<p className="text-muted-foreground text-xs">
						The client has no email yet. The invitation to set a password goes here.
					</p>
				)}
			</div>
			<Button type="submit" variant="outline" disabled={addEmail.isPending}>
				{addEmail.isPending ? "Saving…" : "Add email"}
			</Button>
		</form>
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

function Actions({
	onBack,
	onNext,
	nextLabel = "Continue",
	nextDisabled,
}: {
	onBack?: () => void
	onNext?: () => void
	nextLabel?: string
	nextDisabled?: boolean
}) {
	return (
		<div className="flex justify-between gap-2 pt-2">
			{onBack ? (
				<Button type="button" variant="outline" onClick={onBack}>
					Back
				</Button>
			) : (
				<span />
			)}
			{onNext ? (
				<Button type="button" onClick={onNext} disabled={nextDisabled}>
					{nextLabel}
				</Button>
			) : null}
		</div>
	)
}
