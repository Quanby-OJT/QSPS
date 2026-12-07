import Link from "next/link"

const SCREENS = [
	["sign-in", "Sign in"],
	["sign-in-modal", "Sign in, modal over home"],
	["sign-in-error", "Sign in, error summary"],
	["sign-in-wrong-password", "Sign in, wrong password"],
	["sign-in-locked", "Sign in, locked out"],
	["create-account", "Create account, with privacy-notice consent"],
	["forgot-password", "Forgot password"],
	["check-your-email", "Check your email"],
	["reset-password", "Reset password"],
	["verify-email", "Verify email"],
	["two-factor", "Two-factor code"],
	["mfa-setup", "MFA setup"],
	["claim-account", "Claim account"],
] as const

export default function AuthIndex() {
	return (
		<main className="mx-auto max-w-2xl px-6 py-12">
			<h1 className="text-3xl font-medium tracking-tight">Harbor Ledger, auth</h1>
			<ul className="mt-8">
				{SCREENS.map(([slug, label]) => (
					<li key={slug} className="hl-line-t">
						<Link href={`/dev/redesign/auth/${slug}`} className="hl-row block px-2 py-4 text-lg">{label}</Link>
					</li>
				))}
			</ul>
		</main>
	)
}
