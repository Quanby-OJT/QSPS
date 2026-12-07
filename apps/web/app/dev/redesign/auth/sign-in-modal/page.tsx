import Link from "next/link"

import HomePage from "../../home/page"
import { SignInForm } from "../../_parts/auth"

/** The sign-in dialog opened over the home page (the real app does this with an intercepting route). */
export default function SignInModalPage() {
	return (
		<>
			<div aria-hidden inert>
				<HomePage />
			</div>
			<div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
				<div role="dialog" aria-modal="true" aria-labelledby="signin-title" className="hl-surface relative w-full max-w-md p-6 shadow-lg sm:p-8">
					<Link href="/dev/redesign/home" aria-label="Close" className="hl-quiet absolute right-2 top-2 justify-center px-0">
						<span className="text-xl leading-none" aria-hidden>×</span>
					</Link>
					<SignInForm />
				</div>
			</div>
		</>
	)
}
