import Link from "next/link"

import { linkButton } from "@/core/lib/link-button"

import { AuthLayout, AuthTitle } from "../../_parts/auth"

export default function CheckYourEmailPage() {
	return (
		<AuthLayout>
			<AuthTitle title="Check your email" text="If an account exists for this email, we've sent a reset link." />
			<Link href="/dev/redesign/auth/sign-in" className={linkButton({ className: "w-full" })}>Back to sign in</Link>
		</AuthLayout>
	)
}
