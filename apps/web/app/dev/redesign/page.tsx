import Link from "next/link"

const SCREENS = [
	["home", "Home"],
	["sign-in", "Sign in"],
	["staff-dashboard", "Staff dashboard"],
	["user-management", "User Management"],
	["client-booking", "Client booking"],
	["client-dashboard", "Client dashboard"],
	["verify-sample", "Sample verification result"],
	["auth", "Auth screens and states"],
] as const

export default function RedesignIndex() {
	return (
		<main className="mx-auto max-w-2xl px-6 py-12">
			<h1 className="text-3xl font-medium tracking-tight">Harbor Ledger, web</h1>
			<ul className="mt-8">
				{SCREENS.map(([slug, label]) => (
					<li key={slug} className="hl-line-t">
						<Link href={`/dev/redesign/${slug}`} className="hl-row block px-2 py-4 text-lg">
							{label}
						</Link>
					</li>
				))}
			</ul>
		</main>
	)
}
