"use client"

import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { replaceLocation } from "@/core/lib/navigate"
import { createRetryAfterCapture, RateLimitError } from "@/core/lib/rate-limit-utils"
import { authClient, TWO_FACTOR_CHALLENGE_PATH } from "@/services/better-auth/auth-client"
import { sessionKeys } from "@/features/auth/api/session.hooks"
import { captchaHeaders } from "@/features/auth/captcha/captcha"

import type { Login } from "./login.schema"

/**
 * Thrown when sign-in fails because the account's email is not yet verified.
 * Carries the attempted email so the form can offer to resend verification.
 */
export class UnverifiedEmailError extends Error {
	readonly email: string

	constructor(email: string, message = "Please verify your email before signing in.") {
		super(message)
		this.name = "UnverifiedEmailError"
		this.email = email
	}
}

function isUnverifiedEmailError(error: { message?: string; code?: string; status?: number }) {
	const code = error.code?.toUpperCase() ?? ""
	const message = error.message?.toLowerCase() ?? ""
	return (
		code === "EMAIL_NOT_VERIFIED" ||
		message.includes("not verified") ||
		message.includes("verify your email")
	)
}

/** AUTH-2: the password was right, but the account still needs its second factor. */
function needsSecondFactor(data: unknown): boolean {
	return (data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect === true
}

export function useLoginMutation() {
	const queryClient = useQueryClient()
	const router = useRouter()

	return useMutation({
		mutationFn: async ({
			captchaToken = null,
			...data
		}: Login & { captchaToken?: string | null }) => {
			const retryAfterCapture = createRetryAfterCapture()
			const result = await authClient.signIn.email({
				...data,
				fetchOptions: { ...retryAfterCapture.fetchOptions, headers: captchaHeaders(captchaToken) },
			})
			if (result.error) {
				if (isUnverifiedEmailError(result.error)) {
					throw new UnverifiedEmailError(data.email)
				}
				// AUTH-3: the account is locked after repeated wrong passwords. Shown
				// as the server words it ("locked for N more minutes"), not as a
				// seconds countdown.
				if ((result.error as { code?: string }).code === "ACCOUNT_LOCKED") {
					throw new Error(result.error.message || "This account is temporarily locked.")
				}
				if (result.error.status === 429) {
					throw new RateLimitError(retryAfterCapture.seconds(result.error))
				}
				throw new Error(result.error.message || "Failed to sign in")
			}
			return result
		},
		onSuccess: result => {
			// AUTH-2: no session exists yet, so the code step comes first. An
			// in-app navigation, so the sign in modal on the home page turns into
			// the code modal (the full /login page goes to the full /two-factor page).
			if (needsSecondFactor(result.data)) {
				router.replace(TWO_FACTOR_CHALLENGE_PATH)
				return
			}
			queryClient.invalidateQueries({ queryKey: sessionKeys.all })
			// A full load straight to the dashboard (UI-1). push + refresh raced:
			// the refresh cancelled the push, so the address stayed on /login and
			// the sign in panel stayed open. A full load also gives every page a
			// fresh session, and `replace` keeps /login out of the back button.
			replaceLocation("/dashboard")
		},
	})
}
