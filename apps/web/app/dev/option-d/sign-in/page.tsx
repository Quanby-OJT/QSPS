import Link from "next/link"
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"

import { Brand, Seals } from "../_parts/chrome"
import { Icon } from "../_parts/icon"
import { PageEnter } from "../_parts/motion"

const TICKS = [
	"Book and pay in one visit",
	"Keep every certificate in one account",
	"Download your e-Receipt and QR code",
] as const

export default function SignInPage() {
	return (
		<PageEnter className="od-split">
			<aside className="od-split-l od-dark">
				<Brand />
				<div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
					<h1 data-enter className="od-h1">
						Welcome back
					</h1>
					<p data-enter className="od-lede">
						Sign in to book, pay and keep your documents.
					</p>
					<ul data-enter className="od-ticks">
						{TICKS.map(t => (
							<li key={t}>
								<span className="od-ico">
									<Icon icon={CheckmarkCircle02Icon} />
								</span>
								{t}
							</li>
						))}
					</ul>
				</div>
				<div data-enter>
					<Seals />
				</div>
			</aside>

			<main className="od-split-r">
				<div
					data-enter
					className="od-card"
					style={{
						width: "100%",
						maxWidth: "28rem",
						display: "flex",
						flexDirection: "column",
						gap: "1.5rem",
					}}
				>
					<div>
						<h2 className="od-h3" style={{ fontSize: "1.75rem" }}>
							Sign in
						</h2>
						<p className="od-dim" style={{ marginTop: "0.25rem" }}>
							Use the email you registered with.
						</p>
					</div>
					<form
						aria-label="Sign in"
						style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
					>
						<div>
							<label htmlFor="email" className="od-label">
								Email
							</label>
							<input
								id="email"
								type="email"
								autoComplete="email"
								placeholder="you@example.ph"
								className="od-input"
							/>
						</div>
						<div>
							<div
								style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}
							>
								<label htmlFor="password" className="od-label">
									Password
								</label>
								<Link href="#" className="od-link" style={{ fontSize: "0.9375rem" }}>
									Forgot password?
								</Link>
							</div>
							<input
								id="password"
								type="password"
								autoComplete="current-password"
								className="od-input"
							/>
						</div>
						<div
							role="img"
							aria-label="Placeholder for the Turnstile check"
							className="od-dim"
							style={{
								display: "flex",
								alignItems: "center",
								minHeight: "3.5rem",
								padding: "0 1rem",
								borderRadius: 14,
								background: "var(--e-mist)",
								fontSize: "0.9375rem",
							}}
						>
							Turnstile check goes here
						</div>
						<button
							type="button"
							className="od-btn od-btn-blue od-btn-lg"
							style={{ width: "100%" }}
						>
							Sign in
						</button>
					</form>
					<p className="od-dim" style={{ textAlign: "center" }}>
						New here?{" "}
						<Link href="#" className="od-link">
							Create an account
						</Link>
					</p>
				</div>
			</main>
		</PageEnter>
	)
}
