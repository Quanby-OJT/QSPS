import Link from "next/link"

const SCREENS = [
	["home", "Home"],
	["sign-in", "Sign in"],
	["client-booking", "Client booking, step 3"],
	["processing-queue", "Staff processing queue (compact)"],
	["user-management", "User Management (compact)"],
] as const

export default function OptionCIndex() {
	return (
		<main className="mx-auto max-w-2xl px-6 py-12">
			<h1 className="oc-display text-4xl">Option C, Clinic Calm: web</h1>
			<p className="oc-t2 mt-2">Staff screens use the compact 40px density. Public and client screens keep the big cards.</p>
			<ul className="mt-8 flex flex-col gap-3">
				{SCREENS.map(([slug, label]) => (
					<li key={slug}>
						<Link href={`/dev/option-c/${slug}`} className="oc-card block px-5 py-4 text-lg font-bold" style={{ borderRadius: 20 }}>
							{label}
						</Link>
					</li>
				))}
			</ul>
		</main>
	)
}
