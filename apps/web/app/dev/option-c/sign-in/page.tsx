import Image from "next/image"
import Link from "next/link"

import { ThemeToggle } from "@/core/components/theme-toggle"

import { Photo } from "../_parts/photo"

const SEALS = [
	{ src: "/brand/boq.png", alt: "Bureau of Quarantine", w: 480, h: 403 },
	{ src: "/brand/doh.png", alt: "Department of Health", w: 480, h: 480 },
	{ src: "/brand/ph.png", alt: "Republic of the Philippines", w: 480, h: 480 },
	{ src: "/brand/who.png", alt: "World Health Organization", w: 480, h: 480 },
] as const

export default function SignInPage() {
	return (
		<main className="relative flex min-h-[calc(100svh-28px)] flex-col items-center justify-center gap-6 px-4 py-10">
			<div className="absolute right-4 top-4">
				<ThemeToggle />
			</div>
			<div className="oc-card w-full max-w-md overflow-hidden">
				<Photo kind="hands" position="62% 40%" priority sizes="448px" className="h-36" />
				<div className="flex flex-col gap-6 p-6 sm:p-8">
					<div>
						<h1 className="oc-display text-4xl">Welcome back</h1>
						<p className="oc-t2 mt-2 text-lg">Sign in to book, pay and keep your documents.</p>
					</div>
					<form className="flex flex-col gap-5" aria-label="Sign in">
						<div>
							<label htmlFor="email" className="oc-label">Email</label>
							<input id="email" type="email" autoComplete="email" placeholder="you@example.ph" className="oc-input" />
						</div>
						<div>
							<div className="flex items-baseline justify-between">
								<label htmlFor="password" className="oc-label">Password</label>
								<Link href="#" className="text-sm font-bold underline" style={{ color: "var(--c-blue)" }}>Forgot password?</Link>
							</div>
							<input id="password" type="password" autoComplete="current-password" className="oc-input" />
						</div>
						<div className="oc-sunken flex min-h-14 items-center px-4 text-sm oc-t2" role="img" aria-label="Placeholder for the Turnstile check">
							Turnstile check goes here
						</div>
						<button type="button" className="oc-btn oc-btn-lg w-full">Sign in</button>
					</form>
					<p className="oc-t2 text-center">
						New here?{" "}
						<Link href="#" className="font-bold underline" style={{ color: "var(--c-blue)" }}>Create an account</Link>
					</p>
				</div>
			</div>
			<div className="flex items-center gap-3">
				{SEALS.map(s => (
					<span key={s.src} className="flex size-11 items-center justify-center rounded-full p-1.5" style={{ background: "var(--c-surface)", border: "1px solid var(--c-line)" }}>
						<Image src={s.src} alt={s.alt} width={s.w} height={s.h} className="max-h-full w-auto" />
					</span>
				))}
			</div>
		</main>
	)
}
