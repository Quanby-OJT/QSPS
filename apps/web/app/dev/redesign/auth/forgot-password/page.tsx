import Link from "next/link"

import { Button } from "@/core/components/ui/button"

import { AuthLayout, AuthTitle, TextField, TurnstileSlot } from "../../_parts/auth"

export default function ForgotPasswordPage() {
	return (
		<AuthLayout>
			<AuthTitle title="Forgot password" text="Enter your email and we'll send you a reset link" />
			<form className="flex flex-col gap-6" noValidate>
				<TextField id="email" label="Email" type="email" autoComplete="email" />
				<TurnstileSlot />
				<Button type="button" size="lg" className="h-11 text-base">Send reset link</Button>
			</form>
			<p className="hl-line-t pt-6 text-sm"><Link href="/dev/redesign/auth/sign-in" className="hl-link">Back to sign in</Link></p>
		</AuthLayout>
	)
}
