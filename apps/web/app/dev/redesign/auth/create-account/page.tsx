import Link from "next/link"

import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import { Label } from "@/core/components/ui/label"
import { PRIVACY_NOTICE_TEXT } from "@/features/auth/privacy-notice/lib/privacy-notice"

import { AuthLayout, AuthTitle, TextField, TurnstileSlot } from "../../_parts/auth"

export default function CreateAccountPage() {
	return (
		<AuthLayout>
			<AuthTitle title="Create an account" text="One account for all your BOQ bookings, receipts and certificates." />
			<form className="flex flex-col gap-6" noValidate>
				<TextField id="name" label="Name" autoComplete="name" />
				<TextField id="email" label="Email" type="email" autoComplete="email" />
				<TextField id="password" label="Password" type="password" autoComplete="new-password" hint="Use at least 8 characters." />

				<fieldset className="flex flex-col gap-3">
					<legend className="text-base font-medium">Privacy notice</legend>
					<p id="privacy-notice" className="hl-sunken rounded-lg p-4 text-base leading-7">{PRIVACY_NOTICE_TEXT}</p>
					<div className="flex items-start gap-3">
						<Checkbox id="consent" aria-describedby="privacy-notice" className="mt-1" />
						<Label htmlFor="consent" className="font-normal leading-snug">I have read and accept the privacy notice above.</Label>
					</div>
				</fieldset>

				<TurnstileSlot />
				<Button type="button" size="lg" className="h-11 text-base">Create account</Button>
			</form>
			<p className="hl-line-t pt-6 text-sm">Already have an account? <Link href="/dev/redesign/auth/sign-in" className="hl-link">Sign in</Link></p>
		</AuthLayout>
	)
}
