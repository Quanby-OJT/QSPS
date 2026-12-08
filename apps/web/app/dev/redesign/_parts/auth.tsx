import Link from "next/link"
import { Alert02Icon } from "@hugeicons/core-free-icons"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { ThemeToggle } from "@/core/components/theme-toggle"

import { Certificate } from "./certificate"
import { Seal } from "./chrome"
import { Icon } from "./icon"

/** One auth layout: form on the left, the sample certificate on the right from lg. */
export function AuthLayout({ children, aside = true }: { children: React.ReactNode; aside?: boolean }) {
	return (
		<main className={`grid min-h-[calc(100svh-28px)] ${aside ? "lg:grid-cols-2" : ""}`}>
			<section className="flex flex-col p-6 sm:p-8">
				<div className="flex items-center justify-between gap-4">
					<Link href="/dev/redesign/home" className="flex items-center gap-3" aria-label="Bureau of Quarantine home">
						<Seal className="h-10" />
						<span className="font-medium">Bureau of Quarantine</span>
					</Link>
					<ThemeToggle />
				</div>
				<div className="m-auto flex w-full max-w-sm flex-col gap-6 py-12">{children}</div>
			</section>
			{aside ? (
				<aside aria-label="Your certificates" className="hl-sunken hl-line-l hidden flex-col items-center justify-center gap-8 p-8 lg:flex">
					<Certificate />
					<p className="hl-t2 max-w-[36ch] text-center text-sm leading-relaxed">
						Your certificates are kept in your account. Each one has a QR code anyone can verify.
					</p>
				</aside>
			) : null}
		</main>
	)
}

export function AuthTitle({ title, text }: { title: string; text?: string }) {
	return (
		<div className="flex flex-col gap-2">
			<h1 className="text-3xl font-medium tracking-tight">{title}</h1>
			{text ? <p className="hl-desc text-base leading-relaxed">{text}</p> : null}
		</div>
	)
}

/** A visible label, the shared Input, and its error under it. */
export function TextField({
	id, label, type = "text", defaultValue, error, hint, disabled, autoComplete, action,
}: {
	id: string
	label: string
	type?: string
	defaultValue?: string
	error?: string
	hint?: string
	disabled?: boolean
	autoComplete?: string
	action?: React.ReactNode
}) {
	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-baseline justify-between gap-4">
				<Label htmlFor={id}>{label}</Label>
				{action}
			</div>
			<Input
				id={id}
				type={type}
				defaultValue={defaultValue}
				disabled={disabled}
				autoComplete={autoComplete}
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
				className="h-11 text-base"
			/>
			{error ? <p id={`${id}-error`} className="text-destructive text-sm">{error}</p> : null}
			{!error && hint ? <p id={`${id}-hint`} className="hl-t3 text-sm">{hint}</p> : null}
		</div>
	)
}

/**
 * Placeholder for the real Cloudflare Turnstile widget (AUTH-3). Same size as the
 * "normal" widget, 300 by 65 px. It does nothing: the real widget mounts here.
 */
export function TurnstileSlot() {
	return (
		<div
			role="group"
			aria-label="Security check, Cloudflare Turnstile goes here"
			className="hl-t3 flex h-[65px] w-[300px] max-w-full items-center justify-center rounded-lg border border-dashed border-(color:--h-line-strong) px-4 text-center text-xs"
		>
			Cloudflare Turnstile widget goes here (300 × 65)
		</div>
	)
}

/** Summary of what to fix, shown above the form after a failed submit. Each item links to its field. */
export function ErrorSummary({ items }: { items: readonly { href: string; text: string }[] }) {
	return (
		<div role="alert" className="flex gap-3 rounded-lg border border-(color:--destructive) bg-(--h-surface) p-4">
			<Icon icon={Alert02Icon} className="text-destructive mt-0.5 size-5 shrink-0" />
			<div>
				<p className="font-medium">Fix {items.length} {items.length === 1 ? "problem" : "problems"} to continue</p>
				<ul className="mt-2 flex flex-col gap-1 text-sm">
					{items.map(i => (
						<li key={i.href}><a href={i.href} className="hl-link">{i.text}</a></li>
					))}
				</ul>
			</div>
		</div>
	)
}

export function Banner({ children }: { children: React.ReactNode }) {
	return (
		<div role="alert" className="flex gap-3 rounded-lg border border-(color:--destructive) bg-(--h-surface) p-4 text-sm">
			<Icon icon={Alert02Icon} className="text-destructive mt-0.5 size-5 shrink-0" />
			<p>{children}</p>
		</div>
	)
}

export type SignInState = "default" | "summary" | "wrong" | "locked"

export function SignInForm({ state = "default" }: { state?: SignInState }) {
	const locked = state === "locked"

	return (
		<form className="flex flex-col gap-6" aria-labelledby="signin-title" noValidate>
			<div id="signin-title">
				<AuthTitle title="Sign in" />
			</div>

			{state === "summary" ? (
				<ErrorSummary items={[{ href: "#email", text: "Enter your email" }, { href: "#password", text: "Enter your password" }]} />
			) : null}
			{state === "wrong" ? <Banner>Invalid email or password. Check them and try again.</Banner> : null}
			{locked ? <Banner>Too many attempts. Please try again in 45 seconds.</Banner> : null}

			<TextField
				id="email"
				label="Email"
				type="email"
				autoComplete="email"
				disabled={locked}
				defaultValue={state === "summary" ? "" : "juan.delacruz@example.ph"}
				error={state === "summary" ? "Enter your email" : undefined}
			/>
			<TextField
				id="password"
				label="Password"
				type="password"
				autoComplete="current-password"
				disabled={locked}
				defaultValue={state === "default" ? "correct horse" : ""}
				error={state === "summary" ? "Enter your password" : undefined}
				action={<Link href="/dev/redesign/auth/forgot-password" className="hl-link text-sm">Forgot password</Link>}
			/>

			<TurnstileSlot />

			<Button type="button" size="lg" disabled={locked} className="h-11 text-base">
				{locked ? <span className="hl-tnum">Try again in 45s</span> : "Sign in"}
			</Button>

			<div className="hl-line-t flex flex-col gap-2 pt-6 text-sm">
				<p>No account yet? <Link href="/dev/redesign/auth/create-account" className="hl-link">Create an account</Link></p>
				<p className="hl-desc">Had an account in the old BOQ system? <Link href="/dev/redesign/auth/claim-account" className="hl-link">Claim it</Link></p>
				<p className="hl-desc">BOQ staff? <Link href="#" className="hl-link">Staff sign in</Link></p>
			</div>
		</form>
	)
}
