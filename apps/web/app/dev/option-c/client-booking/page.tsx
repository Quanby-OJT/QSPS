import Link from "next/link"
import { ArrowRight01Icon, Location01Icon } from "@hugeicons/core-free-icons"

import { PublicBar } from "../_parts/chrome"
import { Icon } from "../_parts/icon"

const STEP_NAMES = ["Service", "Location", "Date and time", "Your services", "Questions", "Review", "Confirmation"] as const
const STEP = 3

const DATES = [
	["Mon", "14 Dec", true],
	["Tue", "15 Dec", true],
	["Wed", "16 Dec", false],
	["Thu", "17 Dec", true],
	["Fri", "18 Dec", true],
	["Mon", "21 Dec", true],
] as const

const SLOTS = [
	["8:00 AM", true],
	["9:00 AM", true],
	["10:00 AM", false],
	["11:00 AM", true],
	["1:00 PM", true],
	["2:00 PM", true],
	["3:00 PM", false],
	["4:00 PM", true],
] as const

function Ring() {
	const r = 26
	const c = 2 * Math.PI * r
	return (
		<span className="relative flex size-16 shrink-0 items-center justify-center" role="img" aria-label={`Step ${STEP} of 7`}>
			<svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden>
				<circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" style={{ stroke: "var(--c-sunken)" }} />
				<circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - STEP / 7)} style={{ stroke: "var(--c-blue)" }} />
			</svg>
			<span className="oc-h absolute text-lg">{STEP}/7</span>
		</span>
	)
}

export default function ClientBookingStep3Page() {
	return (
		<>
			<PublicBar />
			<main className="mx-auto grid max-w-5xl gap-6 px-4 py-6 pb-32 sm:px-6 lg:grid-cols-[1fr_20rem] lg:px-8 lg:py-10 lg:pb-10">
				<div className="flex flex-col gap-6">
					<header className="flex items-center gap-4">
						<Ring />
						<div>
							<p className="oc-t2 text-sm font-bold">Book an appointment</p>
							<h1 className="oc-display text-3xl sm:text-4xl">When can you come?</h1>
						</div>
					</header>

					<ol className="flex flex-wrap gap-2" aria-label="Steps">
						{STEP_NAMES.map((name, i) => (
							<li key={name} className="oc-chip" style={i + 1 === STEP ? { background: "var(--c-navy)", color: "var(--c-navy-fg)" } : i + 1 < STEP ? { background: "var(--c-ok-bg)", color: "var(--c-ok-fg)" } : { background: "var(--c-sunken)", color: "var(--c-text-2)" }} aria-current={i + 1 === STEP ? "step" : undefined}>
								{i + 1}. {name}
							</li>
						))}
					</ol>

					<section className="oc-card flex flex-col gap-6 p-6 sm:p-8" aria-labelledby="date-h">
						<fieldset>
							<legend id="date-h" className="oc-h mb-3 text-2xl">Pick a date</legend>
							<div className="oc-choice grid grid-cols-3 gap-3 sm:grid-cols-6">
								{DATES.map(([day, date, open], i) => (
									<div key={date} className="relative">
										<input type="radio" name="date" id={`d${i}`} defaultChecked={i === 1} disabled={!open} />
										<label htmlFor={`d${i}`}>
											<span className="oc-t2 text-xs">{day}</span>
											<span className="text-base">{date}</span>
										</label>
									</div>
								))}
							</div>
							<p className="oc-t3 mt-3 text-sm">Wed 16 Dec has no open slots. <Link href="#" className="font-bold underline" style={{ color: "var(--c-blue)" }}>Ask for an expedite request</Link></p>
						</fieldset>

						<fieldset>
							<legend className="oc-h mb-3 text-2xl">Pick a time</legend>
							<div className="oc-choice grid grid-cols-2 gap-3 sm:grid-cols-4">
								{SLOTS.map(([time, open], i) => (
									<div key={time} className="relative">
										<input type="radio" name="slot" id={`s${i}`} defaultChecked={i === 1} disabled={!open} />
										<label htmlFor={`s${i}`}>{time}</label>
									</div>
								))}
							</div>
						</fieldset>
					</section>

					<div className="flex items-center justify-between gap-3 max-lg:hidden">
						<Link href="#" className="oc-btn oc-btn-ghost">Back</Link>
						<Link href="#" className="oc-btn oc-btn-lg">Next <Icon icon={ArrowRight01Icon} /></Link>
					</div>
				</div>

				<aside className="lg:sticky lg:top-6 lg:self-start" aria-label="Booking summary">
					<div className="oc-card flex flex-col gap-4 p-6">
						<h2 className="oc-h text-xl">Your booking so far</h2>
						<dl className="flex flex-col gap-3 text-[0.9375rem]">
							<div>
								<dt className="oc-t3 text-sm">Service</dt>
								<dd className="font-bold">Yellow fever vaccination</dd>
							</div>
							<div>
								<dt className="oc-t3 text-sm">Station</dt>
								<dd className="flex items-center gap-1 font-bold"><Icon icon={Location01Icon} className="size-4" /> Manila Airport (NAIA)</dd>
							</div>
							<div>
								<dt className="oc-t3 text-sm">Date and time</dt>
								<dd className="font-bold">Tue 15 Dec, 9:00 AM</dd>
							</div>
						</dl>
						<p className="oc-chip oc-chip-warn self-start">Slot held for 10 minutes</p>
					</div>
				</aside>

				<div className="oc-card fixed inset-x-3 bottom-3 z-20 flex items-center justify-between gap-3 p-3 lg:hidden" style={{ borderRadius: 24 }}>
					<Link href="#" className="oc-btn oc-btn-ghost">Back</Link>
					<Link href="#" className="oc-btn flex-1">Next <Icon icon={ArrowRight01Icon} /></Link>
				</div>
			</main>
		</>
	)
}
