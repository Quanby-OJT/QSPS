import Link from "next/link"
import {
	ArrowRight01Icon,
	Calendar03Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	QrCodeIcon,
} from "@hugeicons/core-free-icons"

import { PublicBar, PublicFooter } from "../_parts/chrome"
import { Icon } from "../_parts/icon"
import { Photo, PhotoPlaceholder } from "../_parts/photo"

const SERVICES = [
	["Vaccination", "Yellow fever, polio and MMR, given at a BOQ station.", CheckmarkCircle02Icon],
	["International certification", "Replace or re-issue an ICV, or get a COVID-19 certificate.", File01Icon],
	["Physical examination", "For Filipino and foreign nationals, plus seminars.", Calendar03Icon],
] as const

const STEPS = [
	["Book a slot", "Pick the service, the station and a time."],
	["Pay online", "Pay before your hold ends. Your e-Receipt has a QR code."],
	["Visit the station", "Show your reference number. Staff check you in."],
	["Get your document", "Download it from My Documents."],
] as const

export default function HomePage() {
	return (
		<>
			<PublicBar />
			<main>
				<section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
					<div className="oc-card grid overflow-hidden lg:min-h-[30rem] lg:grid-cols-[1.1fr_1fr]" style={{ borderRadius: 36 }}>
						<div className="flex flex-col justify-center gap-6 p-6 sm:p-10 lg:p-14">
							<p className="oc-chip oc-chip-info self-start">Bureau of Quarantine</p>
							<h1 className="oc-display text-4xl sm:text-5xl lg:text-6xl">Book, pay and collect your quarantine certificates</h1>
							<p className="oc-t2 max-w-[44ch] text-lg leading-relaxed">
								Choose a station and a time, pay securely, and keep every certificate in one account.
							</p>
							<div className="flex flex-wrap gap-3">
								<Link href="/dev/option-c/client-booking" className="oc-btn oc-btn-lg">
									Book an appointment <Icon icon={ArrowRight01Icon} />
								</Link>
								<Link href="#verify" className="oc-btn oc-btn-lg oc-btn-ghost">
									Verify a document
								</Link>
							</div>
						</div>
						<Photo kind="hands" position="62% 50%" priority sizes="(min-width: 1024px) 45vw, 100vw" className="min-h-64 lg:min-h-full" />
					</div>
				</section>

				<section id="services" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
					<h2 className="oc-h text-3xl sm:text-4xl">What you can book</h2>
					<ul className="mt-6 grid gap-4 md:grid-cols-3">
						{SERVICES.map(([name, text, icon]) => (
							<li key={name} className="oc-card flex flex-col gap-3 p-6">
								<span className="flex size-12 items-center justify-center rounded-2xl" style={{ background: "var(--c-blue-soft)", color: "var(--c-blue)" }}>
									<Icon icon={icon} className="size-6" />
								</span>
								<h3 className="oc-h text-xl">{name}</h3>
								<p className="oc-t2">{text}</p>
							</li>
						))}
					</ul>
				</section>

				<section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
					<h2 className="oc-h text-3xl sm:text-4xl">Four easy steps</h2>
					<ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						{STEPS.map(([name, text], i) => (
							<li key={name} className="oc-sunken flex flex-col gap-2 p-5">
								<span className="oc-display text-3xl" style={{ color: "var(--c-blue)" }}>{i + 1}</span>
								<h3 className="oc-h text-lg">{name}</h3>
								<p className="oc-t2 text-[0.9375rem]">{text}</p>
							</li>
						))}
					</ol>
				</section>

				<section id="verify" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
					<div className="oc-photo flex min-h-72 items-end rounded-[36px]">
						<Photo kind="window" position="50% 45%" sizes="(min-width: 1152px) 1152px, 100vw" className="absolute inset-0" />
						<div className="oc-card relative z-10 m-4 flex w-full max-w-xl flex-col gap-4 p-6 sm:m-8 sm:p-8" style={{ borderColor: "var(--c-gold)", borderWidth: 3 }}>
							<h2 className="oc-h text-3xl">Is this certificate genuine?</h2>
							<p className="oc-t2">Scan the QR code on a BOQ document, or type its number. No sign-in needed.</p>
							<Link href="#" className="oc-btn oc-btn-gold oc-btn-lg self-start">
								<Icon icon={QrCodeIcon} /> Verify a document
							</Link>
						</div>
					</div>
				</section>

				<section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
					<div className="grid items-center gap-6 md:grid-cols-[1fr_1.2fr]">
						<div>
							<h2 className="oc-h text-3xl sm:text-4xl">Find a station near you</h2>
							<p className="oc-t2 mt-3 max-w-[40ch] text-lg">Open stations and their hours show up when you book.</p>
						</div>
						<PhotoPlaceholder n={2} subject="Port or airport terminal exterior" className="min-h-48" />
					</div>
				</section>
			</main>
			<PublicFooter />
		</>
	)
}
