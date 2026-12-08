import Link from "next/link"
import {
	ArrowRight01Icon,
	Calendar03Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	QrCodeIcon,
} from "@hugeicons/core-free-icons"

import CountUp from "../_parts/CountUp"

import { SiteFooter, SiteHeader } from "../_parts/chrome"
import { Icon } from "../_parts/icon"
import { PageEnter, Reveal } from "../_parts/motion"
import { Photo } from "../_parts/photo"

const ACTIONS = [
	[
		"Book an appointment",
		"Pick a service, station and time",
		Calendar03Icon,
		"/dev/option-d/client-booking",
	],
	["My documents", "Download certificates and e-Receipts", File01Icon, "/dev/option-d/sign-in"],
	["Verify a document", "Check a certificate with its QR code", QrCodeIcon, "#verify"],
] as const

const SERVICES = [
	["Vaccination", "Yellow fever, polio and MMR, given at a BOQ station.", CheckmarkCircle02Icon],
	[
		"International certification",
		"Replace or re-issue an ICV, or get a COVID-19 certificate.",
		File01Icon,
	],
	["Physical examination", "For Filipino and foreign nationals, plus seminars.", Calendar03Icon],
] as const

const STEPS = [
	["Book a slot", "Pick the service, the station and a time.", "Online"],
	["Pay online", "Pay before your hold ends. Your e-Receipt has a QR code.", "Online"],
	["Visit the station", "Show your reference number. Staff check you in.", "At a BOQ station"],
	["Get your document", "Download it from My Documents.", "Online"],
] as const

const STATS = [
	[148230, "travelers served"],
	[36, "stations nationwide"],
	[212904, "documents issued online"],
] as const

export default function HomePage() {
	return (
		<>
			<PageEnter>
				<section className="od-hero od-dark">
					<SiteHeader tone="dark" />
					<div className="od-wrap">
						<div className="od-hero-grid">
							<div className="od-hero-copy">
								<p data-enter className="od-eyebrow">
									Bureau of Quarantine, Department of Health
								</p>
								<h1 data-enter className="od-h1">
									Book, pay and collect your quarantine certificates
								</h1>
								<p data-enter className="od-lede">
									Choose a station and a time, pay securely, and keep every certificate in one
									account.
								</p>
								<div data-enter className="od-ctas">
									<Link
										href="/dev/option-d/client-booking"
										className="od-btn od-btn-gold od-btn-lg"
									>
										Book an appointment <Icon icon={ArrowRight01Icon} className="od-arrow" />
									</Link>
									<Link href="/dev/option-d/sign-in" className="od-btn od-btn-ghost-dark od-btn-lg">
										Sign in
									</Link>
								</div>
							</div>
							<div data-enter>
								<Photo
									kind="hands"
									position="62% 40%"
									priority
									sizes="(min-width: 960px) 40vw, 100vw"
									className="od-hero-photo"
								/>
							</div>
						</div>
						<ul className="od-actions" aria-label="Quick actions">
							{ACTIONS.map(([title, text, icon, href]) => (
								<li key={title} data-enter>
									<Link href={href} className="od-action">
										<span className="od-ico">
											<Icon icon={icon} />
										</span>
										<span>
											<b>{title}</b>
											<small>{text}</small>
										</span>
										<Icon icon={ArrowRight01Icon} className="od-arrow" />
									</Link>
								</li>
							))}
						</ul>
					</div>
				</section>
			</PageEnter>

			<main>
				<section id="services" className="od-sec" style={{ scrollMarginTop: "1rem" }}>
					<Reveal className="od-wrap">
						<div data-r className="od-sec-head">
							<p className="od-eyebrow">Services</p>
							<h2 className="od-h2">Everything you need before you travel</h2>
						</div>
						<ul className="od-grid od-grid-3">
							{SERVICES.map(([name, text, icon]) => (
								<li key={name} data-r>
									<Link href="/dev/option-d/client-booking" className="od-card od-svc">
										<span className="od-ico">
											<Icon icon={icon} />
										</span>
										<h3 className="od-h3">{name}</h3>
										<p>{text}</p>
										<span className="od-more">
											Book this service <Icon icon={ArrowRight01Icon} className="od-arrow" />
										</span>
									</Link>
								</li>
							))}
						</ul>
					</Reveal>
				</section>

				<section id="how" className="od-sec od-sec-mist" style={{ scrollMarginTop: "1rem" }}>
					<Reveal className="od-wrap">
						<div data-r className="od-sec-head">
							<p className="od-eyebrow">How it works</p>
							<h2 className="od-h2">Four steps, start to finish</h2>
						</div>
						<ol className="od-grid od-grid-4">
							{STEPS.map(([name, text, where], i) => (
								<li
									key={name}
									data-r
									className="od-card"
									style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
								>
									<span className="od-step-n od-num">{i + 1}</span>
									<span className="od-badge">{where}</span>
									<h3 className="od-h3">{name}</h3>
									<p className="od-dim">{text}</p>
								</li>
							))}
						</ol>
					</Reveal>
				</section>

				<section className="od-sec od-sec-navy od-dark" aria-labelledby="stats-h">
					<Reveal className="od-wrap">
						<div data-r className="od-sec-head" style={{ marginBottom: "2rem" }}>
							<p className="od-eyebrow">The service in numbers</p>
							<h2 id="stats-h" className="od-h2">
								Trusted at every BOQ station
							</h2>
						</div>
						<dl data-r className="od-stats">
							{STATS.map(([n, label]) => (
								<div key={label} className="od-stat">
									<dd className="od-stat-n od-num">
										<CountUp to={n} separator="," duration={1.6} />
									</dd>
									<dt className="od-stat-l">{label}</dt>
								</div>
							))}
						</dl>
						<p
							data-r
							style={{ marginTop: "1.5rem", fontSize: "0.9375rem", color: "var(--e-on-navy-2)" }}
						>
							Sample figures for this prototype, not real data.
						</p>
					</Reveal>
				</section>

				<section id="verify" className="od-sec" style={{ scrollMarginTop: "1rem" }}>
					<Reveal className="od-wrap">
						<div data-r className="od-verify">
							<div
								style={{
									display: "flex",
									flexDirection: "column",
									gap: "1.25rem",
									alignItems: "flex-start",
								}}
							>
								<p className="od-eyebrow">Document check</p>
								<h2 className="od-h2">Is this certificate genuine?</h2>
								<p className="od-lede">
									Scan the QR code on a BOQ document, or type its number. No sign-in needed.
								</p>
								<Link href="#" className="od-btn od-btn-blue od-btn-lg">
									<Icon icon={QrCodeIcon} /> Verify a document
								</Link>
							</div>
							<Photo kind="window" position="50% 45%" sizes="(min-width: 960px) 40vw, 100vw" />
						</div>
					</Reveal>
				</section>
			</main>
			<SiteFooter />
		</>
	)
}
