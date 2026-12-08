import { Button } from "@/core/components/ui/button"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/core/components/ui/input-otp"
import { Label } from "@/core/components/ui/label"

import { AuthLayout, AuthTitle } from "../../_parts/auth"

const METHODS = ["Authenticator", "Email / SMS code", "Recovery code"] as const

export default function TwoFactorPage() {
	return (
		<AuthLayout>
			<AuthTitle title="Confirm it's you" text="Your password was accepted. One more step to sign in." />
			<nav aria-label="Verification method" className="flex flex-wrap gap-1">
				{METHODS.map((m, i) => (
					<span key={m} className="hl-nav min-h-10" aria-current={i === 0 ? "page" : undefined}>{m}</span>
				))}
			</nav>
			<form className="flex flex-col gap-6">
				<p className="hl-t2 text-sm leading-relaxed">Open your authenticator app and enter the 6-digit code shown for QSPS.</p>
				<div className="flex flex-col gap-2">
					<Label htmlFor="code">6-digit code</Label>
					<InputOTP id="code" maxLength={6}>
						<InputOTPGroup>
							{[0, 1, 2, 3, 4, 5].map(i => <InputOTPSlot key={i} index={i} className="size-11 text-base" />)}
						</InputOTPGroup>
					</InputOTP>
				</div>
				<Button type="button" size="lg" className="h-11 text-base">Verify and sign in</Button>
			</form>
		</AuthLayout>
	)
}
