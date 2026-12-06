"use client"

import { useState, type FormEvent } from "react"
import { toast } from "sonner"

import {
	ClientProfileDetailsSchema,
	type ClientProfile,
	type ClientProfileDetails,
} from "@repo/contracts"

import { GenderSelect, NationalitySelect } from "@/core/components/profile-choice-fields"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import {
	Field,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { useIsQueryLoading } from "@/services/tanstack-query/use-query-loading"

import {
	ProfileSaveError,
	useMyProfileQuery,
	useUpdateMyProfileMutation,
	type ProfileField,
} from "../api/account-profile.hooks"

type FieldErrors = Partial<Record<ProfileField, string>>

const NOT_PROVIDED = "Not provided"

const longDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" })

/** "1995-06-15" → "June 15, 1995". The date has no time zone, so it is read as UTC. */
function formatBirthDate(value: string | null): string {
	if (!value) return NOT_PROVIDED
	const date = new Date(`${value}T00:00:00Z`)
	if (Number.isNaN(date.getTime())) return value
	return longDate.format(date)
}

/** Today in the browser's calendar, as YYYY-MM-DD, for the date picker's limit. */
function todayIso(): string {
	const now = new Date()
	const month = String(now.getMonth() + 1).padStart(2, "0")
	const day = String(now.getDate()).padStart(2, "0")
	return `${String(now.getFullYear())}-${month}-${day}`
}

function detailsOf(profile: ClientProfile): ClientProfileDetails {
	return {
		name: profile.name,
		birthDate: profile.birthDate ?? "",
		nationality: profile.nationality ?? "",
		gender: profile.gender ?? "",
	}
}

/** The first message the schema gives for each field. */
function validate(values: ClientProfileDetails): {
	errors: FieldErrors
	parsed: ClientProfileDetails | null
} {
	const result = ClientProfileDetailsSchema.safeParse(values)
	if (result.success) return { errors: {}, parsed: result.data }
	const errors: FieldErrors = {}
	for (const issue of result.error.issues) {
		const field = issue.path[0] as ProfileField | undefined
		if (field && !errors[field]) errors[field] = issue.message
	}
	return { errors, parsed: null }
}

/** Whether any field differs from the saved profile, ignoring surrounding spaces. */
function hasChanges(values: ClientProfileDetails, saved: ClientProfileDetails): boolean {
	return (Object.keys(saved) as ProfileField[]).some(
		field => values[field].trim() !== saved[field].trim()
	)
}

/**
 * RON-295: the signed-in user's own profile at the top of the Account page.
 * Email is shown but cannot be changed. Users who may manage their profile
 * edit the details here; the server checks every field again and audits the
 * change.
 */
export function ProfileInformationCard({ canEdit }: { canEdit: boolean }) {
	const query = useMyProfileQuery()
	const isQueryLoading = useIsQueryLoading()
	const hydrated = useHydrated()
	const loading = !hydrated || isQueryLoading(query)

	return (
		<Card className="p-0 shadow-sm">
			<CardContent className="flex flex-col gap-5 p-6 sm:p-8">
				{loading ? (
					<>
						<CardHeading />
						<div className="flex flex-col gap-3" role="status" aria-label="Loading your profile">
							<Skeleton className="h-10 w-full" />
							<Skeleton className="h-24 w-full" />
						</div>
					</>
				) : query.isError ? (
					<>
						<CardHeading />
						<div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4">
							<p className="text-sm font-medium">Could not load your profile.</p>
							<p className="text-muted-foreground mt-1 text-sm">{query.error.message}</p>
							<Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>
								Retry
							</Button>
						</div>
					</>
				) : query.data ? (
					<ProfileInformation profile={query.data} canEdit={canEdit} />
				) : null}
			</CardContent>
		</Card>
	)
}

function CardHeading({ action }: { action?: React.ReactNode }) {
	return (
		<div className="flex items-start justify-between gap-4">
			<div className="flex flex-col gap-1">
				<h2 className="text-lg font-bold">Profile information</h2>
				<p className="text-muted-foreground text-sm">
					The personal details on your bookings and documents.
				</p>
			</div>
			{action}
		</div>
	)
}

function EmailNote() {
	return <FieldDescription id="profile-email-note">Email can&apos;t be changed.</FieldDescription>
}

function ProfileInformation({ profile, canEdit }: { profile: ClientProfile; canEdit: boolean }) {
	const [editing, setEditing] = useState(false)

	if (editing) {
		return (
			<>
				<CardHeading />
				<ProfileForm profile={profile} onDone={() => setEditing(false)} />
			</>
		)
	}

	const rows: Array<{ label: string; value: string }> = [
		{ label: "Full name", value: profile.name || NOT_PROVIDED },
		{ label: "Birth date", value: formatBirthDate(profile.birthDate) },
		{ label: "Gender", value: profile.gender || NOT_PROVIDED },
		{ label: "Nationality", value: profile.nationality || NOT_PROVIDED },
	]

	return (
		<>
			<CardHeading
				action={
					canEdit ? (
						<Button
							type="button"
							variant="outline"
							className="hover:cursor-pointer"
							onClick={() => setEditing(true)}
						>
							Edit
						</Button>
					) : undefined
				}
			/>
			<dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
				{rows.map(row => (
					<div key={row.label} className="flex flex-col gap-1">
						<dt className="text-muted-foreground text-sm">{row.label}</dt>
						<dd className="text-sm font-semibold break-words">{row.value}</dd>
					</div>
				))}
				<div className="flex flex-col gap-1 sm:col-span-2">
					<dt className="text-muted-foreground text-sm">Email</dt>
					<dd className="flex flex-col gap-1">
						<span className="text-sm font-semibold break-all">{profile.email ?? "No email"}</span>
						<EmailNote />
					</dd>
				</div>
			</dl>
			{canEdit ? null : (
				<p className="text-muted-foreground text-sm">
					To change these details, contact your system administrator.
				</p>
			)}
		</>
	)
}

function ProfileForm({ profile, onDone }: { profile: ClientProfile; onDone: () => void }) {
	const save = useUpdateMyProfileMutation()
	const saved = detailsOf(profile)
	const [values, setValues] = useState<ClientProfileDetails>(saved)
	const [errors, setErrors] = useState<FieldErrors>({})
	const [formError, setFormError] = useState<string | null>(null)

	const changed = hasChanges(values, saved)
	const busy = save.isPending

	function update(field: ProfileField, value: string) {
		setValues(current => ({ ...current, [field]: value }))
		// A new value replaces the old message; it is checked again on blur.
		setErrors(current => ({ ...current, [field]: undefined }))
		setFormError(null)
	}

	function check(field: ProfileField) {
		setErrors(current => ({ ...current, [field]: validate(values).errors[field] }))
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const { errors: found, parsed } = validate(values)
		setErrors(found)
		if (!parsed || !changed) return
		setFormError(null)
		try {
			await save.mutateAsync(parsed)
			toast.success("Profile updated")
			onDone()
		} catch (error) {
			const message =
				error instanceof Error && error.message
					? error.message
					: "Something went wrong. Please try again."
			if (error instanceof ProfileSaveError && Object.keys(error.fieldErrors).length > 0) {
				setErrors(error.fieldErrors)
			} else {
				setFormError(message)
			}
			toast.error("Your profile was not saved", { description: message })
		}
	}

	function invalid(field: ProfileField): boolean {
		return Boolean(errors[field])
	}

	function describedBy(field: ProfileField): string | undefined {
		return errors[field] ? `profile-${field}-error` : undefined
	}

	return (
		<form noValidate onSubmit={event => void submit(event)} aria-label="Edit profile information">
			<FieldGroup>
				<div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
					<Field data-invalid={invalid("name") || undefined} className="sm:col-span-2">
						<FieldLabel htmlFor="profile-name">Full name</FieldLabel>
						<Input
							id="profile-name"
							name="name"
							autoComplete="name"
							maxLength={100}
							value={values.name}
							onChange={event => update("name", event.target.value)}
							onBlur={() => check("name")}
							aria-invalid={invalid("name") || undefined}
							aria-describedby={describedBy("name")}
							disabled={busy}
							required
						/>
						<FieldError id="profile-name-error">{errors.name}</FieldError>
					</Field>

					<Field data-invalid={invalid("birthDate") || undefined}>
						<FieldLabel htmlFor="profile-birth-date">Birth date</FieldLabel>
						<Input
							id="profile-birth-date"
							name="birthDate"
							type="date"
							autoComplete="bday"
							min="1900-01-01"
							max={todayIso()}
							value={values.birthDate}
							onChange={event => update("birthDate", event.target.value)}
							onBlur={() => check("birthDate")}
							aria-invalid={invalid("birthDate") || undefined}
							aria-describedby={describedBy("birthDate")}
							disabled={busy}
							required
						/>
						<FieldError id="profile-birthDate-error">{errors.birthDate}</FieldError>
					</Field>

					<Field data-invalid={invalid("gender") || undefined}>
						<FieldLabel htmlFor="profile-gender">Gender</FieldLabel>
						<GenderSelect
							id="profile-gender"
							value={values.gender}
							onChange={value => update("gender", value)}
							onBlur={() => check("gender")}
							disabled={busy}
							invalid={invalid("gender")}
							describedBy={describedBy("gender") ?? "profile-gender-help"}
						/>
						{errors.gender ? (
							<FieldError id="profile-gender-error">{errors.gender}</FieldError>
						) : (
							<FieldDescription id="profile-gender-help">
								Choose one, or pick Other to describe it in your own words.
							</FieldDescription>
						)}
					</Field>

					<Field data-invalid={invalid("nationality") || undefined} className="sm:col-span-2">
						<FieldLabel htmlFor="profile-nationality">Nationality</FieldLabel>
						<NationalitySelect
							id="profile-nationality"
							value={values.nationality}
							onChange={value => update("nationality", value)}
							onBlur={() => check("nationality")}
							disabled={busy}
							invalid={invalid("nationality")}
							describedBy={describedBy("nationality")}
						/>
						<FieldError id="profile-nationality-error">{errors.nationality}</FieldError>
					</Field>

					<Field className="sm:col-span-2">
						<FieldLabel htmlFor="profile-email">Email</FieldLabel>
						<Input
							id="profile-email"
							type="email"
							value={profile.email ?? "No email"}
							readOnly
							disabled
							aria-describedby="profile-email-note"
						/>
						<EmailNote />
					</Field>
				</div>

				{formError ? (
					<div
						role="alert"
						className="bg-destructive/10 text-destructive dark:bg-destructive/20 rounded-lg p-3 text-sm"
					>
						{formError}
					</div>
				) : null}

				<div className="flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:justify-end">
					<Button
						type="button"
						variant="outline"
						className="h-11 hover:cursor-pointer"
						onClick={onDone}
						disabled={busy}
					>
						Cancel
					</Button>
					<Button type="submit" className="h-11 hover:cursor-pointer" disabled={busy || !changed}>
						{busy ? "Saving..." : "Save changes"}
					</Button>
				</div>
			</FieldGroup>
		</form>
	)
}
