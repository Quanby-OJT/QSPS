import Link from "next/link"
import { ArrowRight01Icon, Location01Icon } from "@hugeicons/core-free-icons"

import { SiteHeader } from "../_parts/chrome"
import { Icon } from "../_parts/icon"
import { PageEnter } from "../_parts/motion"

const STEP_NAMES = [
	"Service",
	"Location",
	"Date and time",
	"Your services",
	"Questions",
	"Review",
	"Confirmation",
] as const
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

export default function ClientBookingStep3Page() {
	return (
		<PageEnter>
			<SiteHeader active="book" />
			<main className="od-wrap od-book">
				<div style={{ display: "flex", flexDirection: "column", gap: "2rem", minWidth: 0 }}>
					<header data-enter style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
						<p className="od-eyebrow">Book an appointment</p>
						<h1 className="od-h1" style={{ fontSize: "clamp(2.5rem, 5vw, 3.75rem)" }}>
							When can you come?
						</h1>
						<div
							role="progressbar"
							aria-label="Booking progress"
							aria-valuemin={1}
							aria-valuemax={7}
							aria-valuenow={STEP}
							aria-valuetext={`Step ${STEP} of 7: ${STEP_NAMES[STEP - 1]}`}
						>
							<div className="od-segs" aria-hidden>
								{STEP_NAMES.map((name, i) => (
									<span key={name} className={i + 1 < STEP ? "on" : i + 1 === STEP ? "now" : ""} />
								))}
							</div>
							<p className="od-dim" style={{ marginTop: "0.5rem", fontSize: "0.9375rem" }}>
								<b style={{ color: "var(--e-ink)" }}>Step {STEP} of 7:</b> {STEP_NAMES[STEP - 1]}
							</p>
						</div>
					</header>

					<section
						data-enter
						className="od-card"
						style={{ display: "flex", flexDirection: "column", gap: "2rem" }}
						aria-label="Date and time"
					>
						<fieldset className="od-fieldset">
							<legend className="od-h3">Pick a date</legend>
							<div
								className="od-choice od-grid"
								style={{
									gridTemplateColumns: "repeat(auto-fill, minmax(6rem, 1fr))",
									gap: "0.75rem",
								}}
							>
								{DATES.map(([day, date, open], i) => (
									<div key={date} style={{ position: "relative" }}>
										<input
											type="radio"
											name="date"
											id={`d${i}`}
											defaultChecked={i === 1}
											disabled={!open}
										/>
										<label htmlFor={`d${i}`}>
											<small>{day}</small>
											{date}
										</label>
									</div>
								))}
							</div>
							<p className="od-dim" style={{ marginTop: "0.875rem", fontSize: "0.9375rem" }}>
								Wed 16 Dec has no open slots.{" "}
								<Link href="#" className="od-link">
									Ask for an expedite request
								</Link>
							</p>
						</fieldset>

						<fieldset className="od-fieldset">
							<legend className="od-h3">Pick a time</legend>
							<div
								className="od-choice od-grid"
								style={{
									gridTemplateColumns: "repeat(auto-fill, minmax(6rem, 1fr))",
									gap: "0.75rem",
								}}
							>
								{SLOTS.map(([time, open], i) => (
									<div key={time} style={{ position: "relative" }}>
										<input
											type="radio"
											name="slot"
											id={`s${i}`}
											defaultChecked={i === 1}
											disabled={!open}
										/>
										<label htmlFor={`s${i}`}>{time}</label>
									</div>
								))}
							</div>
						</fieldset>
					</section>

					<div
						data-enter
						style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem" }}
					>
						<Link href="#" className="od-btn od-btn-ghost od-btn-lg">
							Back
						</Link>
						<Link href="#" className="od-btn od-btn-blue od-btn-lg">
							Next <Icon icon={ArrowRight01Icon} className="od-arrow" />
						</Link>
					</div>
				</div>

				<aside data-enter className="od-summary" aria-label="Booking summary">
					<h2 className="od-h3">Your booking so far</h2>
					<dl
						style={{ display: "flex", flexDirection: "column", gap: "1rem", marginTop: "1.25rem" }}
					>
						<div>
							<dt>Service</dt>
							<dd>Yellow fever vaccination</dd>
						</div>
						<div>
							<dt>Station</dt>
							<dd style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
								<Icon icon={Location01Icon} /> Manila Airport (NAIA)
							</dd>
						</div>
						<div>
							<dt>Date and time</dt>
							<dd>Tue 15 Dec, 9:00 AM</dd>
						</div>
					</dl>
					<p className="od-chip od-chip-warn" style={{ marginTop: "1.5rem" }}>
						Slot held for 10 minutes
					</p>
				</aside>
			</main>
		</PageEnter>
	)
}
