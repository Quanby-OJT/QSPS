import type { Metadata } from "next"

import { AnalyticsIdentityStamp } from "@/services/analytics/analytics-identity-stamp"
import { ForgotPasswordForm } from "@/features/auth/forgot-password/components/forgot-password-form"

export const metadata: Metadata = { title: "Claim your account" }

/**
 * MIG-2: clients imported from the legacy system have no password. They ask
 * here for the set-password link, the same Better Auth email as a reset. The
 * answer never says whether the address has an account.
 */
export default function ClaimAccountPage() {
	return (
		<section className="flex flex-1 flex-col items-center justify-center">
			{/* Signed out: clears a previous user's PostHog identity. */}
			<AnalyticsIdentityStamp userId={null} />
			<div className="w-full max-w-md">
				<ForgotPasswordForm variant="claim" className="w-full" />
			</div>
		</section>
	)
}
