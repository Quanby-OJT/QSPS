import Link from "next/link"
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"

import { linkButton } from "@/core/lib/link-button"

import { AuthLayout, AuthTitle } from "../../_parts/auth"
import { Icon } from "../../_parts/icon"

export default function VerifyEmailPage() {
	return (
		<AuthLayout>
			<Icon icon={CheckmarkCircle02Icon} className="text-success size-10" />
			<AuthTitle title="Email verified" text="Your email address has been confirmed." />
			<Link href="/dev/redesign/auth/sign-in" className={linkButton({ className: "w-full" })}>Continue to sign in</Link>
		</AuthLayout>
	)
}
