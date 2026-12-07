import { Button } from "@/core/components/ui/button"

import { AuthLayout, AuthTitle, TextField, TurnstileSlot } from "../../_parts/auth"

export default function ResetPasswordPage() {
	return (
		<AuthLayout>
			<AuthTitle title="Reset password" text="Choose a new password for your account." />
			<form className="flex flex-col gap-6" noValidate>
				<TextField id="new" label="New password" type="password" autoComplete="new-password" hint="Use at least 8 characters." />
				<TextField id="confirm" label="Confirm password" type="password" autoComplete="new-password" />
				<TurnstileSlot />
				<Button type="button" size="lg" className="h-11 text-base">Reset password</Button>
			</form>
		</AuthLayout>
	)
}
