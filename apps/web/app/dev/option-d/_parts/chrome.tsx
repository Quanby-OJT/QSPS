import Image from "next/image"
import Link from "next/link"
import { Notification01Icon } from "@hugeicons/core-free-icons"

import { Icon } from "./icon"

const SEALS = [
	{ src: "/brand/boq.png", alt: "Bureau of Quarantine", w: 480, h: 403 },
	{ src: "/brand/doh.png", alt: "Department of Health", w: 480, h: 480 },
	{ src: "/brand/ph.png", alt: "Republic of the Philippines", w: 480, h: 480 },
	{ src: "/brand/who.png", alt: "World Health Organization", w: 480, h: 480 },
] as const

export function Seals() {
	return (
		<div className="od-seals">
			{SEALS.map(s => (
				<span key={s.src}>
					<Image src={s.src} alt={s.alt} width={s.w} height={s.h} />
				</span>
			))}
		</div>
	)
}

export function Brand({ sub = "Bureau of Quarantine" }: { sub?: string }) {
	return (
		<Link href="/dev/option-d/home" className="od-brand">
			<Image src="/brand/boq.png" alt="Bureau of Quarantine seal" width={480} height={403} />
			<span>
				<b>QSPS</b>
				<small>{sub}</small>
			</span>
		</Link>
	)
}

/** Public header. `tone="dark"` sits on the navy hero; `light` sits on white. */
export function SiteHeader({
	tone = "light",
	active,
}: {
	tone?: "dark" | "light"
	active?: "sign-in" | "book"
}) {
	const dark = tone === "dark"
	return (
		<header
			className={`od-top ${dark ? "od-dark" : ""}`}
			style={dark ? undefined : { borderBottom: "1px solid var(--e-line)" }}
		>
			<div className="od-wrap od-top-in">
				<Brand />
				<nav aria-label="Main" className="od-nav">
					<Link href="/dev/option-d/home#services" className="od-hide-md">
						Services
					</Link>
					<Link href="/dev/option-d/home#how" className="od-hide-md">
						How it works
					</Link>
					<Link href="/dev/option-d/home#verify" className="od-hide-md">
						Verify a document
					</Link>
					<Link
						href="/dev/option-d/sign-in"
						className="od-hide-sm"
						aria-current={active === "sign-in" ? "page" : undefined}
					>
						Sign in
					</Link>
					<Link
						href="/dev/option-d/client-booking"
						className={`od-btn od-btn-sm ${dark ? "od-btn-gold" : ""}`}
						aria-current={active === "book" ? "page" : undefined}
					>
						Book now
					</Link>
				</nav>
			</div>
		</header>
	)
}

export function SiteFooter() {
	return (
		<footer className="od-foot od-dark">
			<div className="od-wrap">
				<div className="od-foot-grid">
					<div>
						<Brand />
						<p style={{ marginTop: "1rem", maxWidth: "34ch", color: "var(--e-on-navy-2)" }}>
							Book, pay and collect your quarantine certificates in one account.
						</p>
						<Seals />
					</div>
					<nav aria-labelledby="f1">
						<h2 id="f1">Services</h2>
						<ul>
							<li>
								<Link href="/dev/option-d/client-booking">Book an appointment</Link>
							</li>
							<li>
								<Link href="/dev/option-d/home#verify">Verify a document</Link>
							</li>
							<li>
								<Link href="/dev/option-d/sign-in">My documents</Link>
							</li>
						</ul>
					</nav>
					<nav aria-labelledby="f2">
						<h2 id="f2">About</h2>
						<ul>
							<li>
								<Link href="#">Help</Link>
							</li>
							<li>
								<Link href="#">BOQ website</Link>
							</li>
							<li>
								<Link href="#">Stations</Link>
							</li>
						</ul>
					</nav>
				</div>
				<div className="od-foot-legal">
					<span>Contact our support through the Help page.</span>
					<span style={{ display: "flex", gap: "1.5rem" }}>
						<Link href="#">Terms and policies</Link>
						<Link href="#">Privacy Notice</Link>
					</span>
				</div>
			</div>
		</footer>
	)
}

/** Staff bar: compact, with the two staff screens as tabs. */
export function StaffBar({ active }: { active: "queue" | "users" }) {
	return (
		<header className="od-staffbar od-dark">
			<div className="od-wrap od-staffbar-in" style={{ width: "min(100% - 2rem, 88rem)" }}>
				<Brand sub="Staff" />
				<nav aria-label="Staff" className="od-tabs">
					<Link
						href="/dev/option-d/processing-queue"
						aria-current={active === "queue" ? "page" : undefined}
					>
						Processing queue
					</Link>
					<Link
						href="/dev/option-d/user-management"
						aria-current={active === "users" ? "page" : undefined}
					>
						User Management
					</Link>
				</nav>
				<span
					style={{
						display: "flex",
						alignItems: "center",
						gap: "0.5rem",
						fontSize: "0.875rem",
						color: "var(--e-on-navy-2)",
					}}
				>
					<Icon icon={Notification01Icon} />
					<span className="od-hide-sm">Liza Fernandez, Processing Officer</span>
				</span>
			</div>
		</header>
	)
}
