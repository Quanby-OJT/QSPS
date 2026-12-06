"use client"

import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { ClientProfile, ClientProfileDetails } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { sessionKeys } from "@/features/auth/api/session.hooks"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export type ProfileField = keyof ClientProfileDetails

type ErrorBody = {
	message?: string
	error?: { message?: string }
	/** oRPC input validation puts the field messages here. */
	data?: { issues?: Array<{ path?: Array<string | number>; message?: string }> }
}

/** A failed profile request, with the server's message for each field it refused. */
export class ProfileSaveError extends ApiError {
	readonly fieldErrors: Partial<Record<ProfileField, string>>

	constructor(status: number, message: string, fieldErrors: Partial<Record<ProfileField, string>>) {
		super(status, message)
		this.name = "ProfileSaveError"
		this.fieldErrors = fieldErrors
	}
}

const PROFILE_FIELDS: readonly string[] = ["name", "birthDate", "nationality", "gender"]

async function profileFetch(init?: RequestInit): Promise<ClientProfile> {
	const response = await fetch(`${API_BASE}/me/profile`, {
		...init,
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
	})

	if (!response.ok) {
		let message = `Request failed (${response.status})`
		const fieldErrors: Partial<Record<ProfileField, string>> = {}
		try {
			const body = (await response.json()) as ErrorBody
			const issues = body?.data?.issues ?? []
			for (const issue of issues) {
				const field = issue.path?.[0]
				if (typeof field === "string" && PROFILE_FIELDS.includes(field) && issue.message) {
					fieldErrors[field as ProfileField] ??= issue.message
				}
			}
			message = issues[0]?.message ?? body?.message ?? body?.error?.message ?? message
		} catch {
			// Error bodies may be empty or non-JSON.
		}
		throw new ProfileSaveError(response.status, message, fieldErrors)
	}

	return (await response.json()) as ClientProfile
}

export const accountProfileKeys = {
	profile: ["me", "profile"] as const,
}

/** AUTH-1 / RON-295: the signed-in user's own profile. Needs only a session. */
export function useMyProfileQuery() {
	return useQuery({
		queryKey: accountProfileKeys.profile,
		queryFn: () => profileFetch(),
	})
}

/**
 * RON-295: save the editable profile details. The mobile number is left out,
 * so the server keeps it (it changes through the verified SMS flow). The
 * sidebar reads the name from the server session, so the page is refreshed.
 */
export function useUpdateMyProfileMutation() {
	const router = useRouter()
	const queryClient = useQueryClient()

	return useMutation({
		mutationFn: (input: ClientProfileDetails) =>
			profileFetch({ method: "PUT", body: JSON.stringify(input) }),
		onSuccess: saved => {
			queryClient.setQueryData(accountProfileKeys.profile, saved)
			void queryClient.invalidateQueries({ queryKey: sessionKeys.all })
			router.refresh()
		},
	})
}
