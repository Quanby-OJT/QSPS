import { Button } from "@/core/components/ui/button"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/core/components/ui/input-otp"
import { Label } from "@/core/components/ui/label"

import { AuthLayout, AuthTitle } from "../../_parts/auth"
import { PlainQr } from "../../_parts/qr"

const STEPS = ["Confirm password", "Scan and verify", "Save recovery codes"] as const
const CURRENT = 1

export default function MfaSetupPage() {
	return (
		<AuthLayout>
			<AuthTitle title="Set up two-factor authentication" text="Staff accounts must use two-step sign-in. It keeps client records and payments safe even if your password is exposed." />
			<ol aria-label="Progress" className="grid grid-cols-3 gap-2 text-center text-xs">
				{STEPS.map((label, i) => (
					<li key={label} aria-current={i === CURRENT ? "step" : undefined} className="flex flex-col items-center gap-2">
						<span className={`hl-tnum flex size-6 items-center justify-center rounded-full text-xs ${i < CURRENT ? "bg-(--h-blue) text-(color:--h-bg)" : i === CURRENT ? "border border-(color:--h-blue) text-(color:--h-blue)" : "border border-(color:--h-line-strong)"}`}>{i + 1}</span>
						<span className={i === CURRENT ? "font-medium" : "hl-t3"}>{label}</span>
					</li>
				))}
			</ol>
			<form className="flex flex-col gap-6">
				<p className="text-sm leading-relaxed">Scan this with an authenticator app such as Google Authenticator, Microsoft Authenticator or Authy, then enter the code it shows.</p>
				<div className="flex justify-center">
					<div className="rounded-lg border border-(color:--h-line) bg-white p-3">
						<PlainQr value="otpauth://totp/QSPS:sample?secret=SAMPLESAMPLESAMPL&issuer=QSPS" size={160} />
					</div>
				</div>
				<p className="hl-t3 text-center text-xs">
					Sample key for design review, do not scan. Can&apos;t scan? Enter this key instead:
					<span className="hl-mono mt-2 block text-sm text-(color:--h-text)">SAMP LESA MPLE SAMP</span>
				</p>
				<div className="flex flex-col gap-2">
					<Label htmlFor="code">6-digit code</Label>
					<InputOTP id="code" maxLength={6}>
						<InputOTPGroup>
							{[0, 1, 2, 3, 4, 5].map(i => <InputOTPSlot key={i} index={i} className="size-11 text-base" />)}
						</InputOTPGroup>
					</InputOTP>
				</div>
				<Button type="button" size="lg" className="h-11 text-base">Verify code</Button>
			</form>
		</AuthLayout>
	)
}
