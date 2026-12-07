import Link from "next/link"
import { Tick02Icon } from "@hugeicons/core-free-icons"

import { Button } from "@/core/components/ui/button"

import { ClientShell } from "../_parts/chrome"
import { Icon } from "../_parts/icon"

const STEPS = ["Service", "Location", "Date and time", "Your services", "Questions", "Review", "Confirmation"] as const
const CURRENT = 2

const SLOTS: readonly [string, number, number][] = [
	["8:00 am", 0, 12], ["8:30 am", 2, 12], ["9:00 am", 5, 12], ["9:30 am", 6, 12],
	["10:00 am", 4, 12], ["10:30 am", 0, 12], ["11:00 am", 7, 12], ["1:00 pm", 9, 12],
]
const SELECTED = "9:30 am"

/** December 2026 starts on a Tuesday. */
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)
const OFFSET = 2
const CLOSED = new Set([5, 6, 12, 13, 19, 20, 25, 26])
const SELECTED_DAY = 14

export default function ClientBookingPage() {
	return (
		<ClientShell activeHref="/book">
			<h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Book an appointment</h1>

			<div className="mt-8 grid gap-8 lg:grid-cols-[14rem_1fr] xl:grid-cols-[14rem_1fr_20rem]">
				<div className="lg:hidden">
					<p className="text-sm font-medium">Step {CURRENT + 1} of {STEPS.length} <span className="hl-t3 font-normal">· {STEPS[CURRENT]}</span></p>
					<div className="mt-2 h-1 rounded-full bg-(--h-sunken)" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={CURRENT + 1} aria-label="Booking progress">
						<div className="h-1 rounded-full bg-(--h-blue)" style={{ width: `${((CURRENT + 1) / STEPS.length) * 100}%` }} />
					</div>
				</div>
				<ol aria-label="Booking steps" className="hidden flex-col gap-1 lg:flex">
					{STEPS.map((label, i) => (
						<li
							key={label}
							aria-current={i === CURRENT ? "step" : undefined}
							className={`flex min-h-10 shrink-0 items-center gap-3 rounded-lg px-3 text-sm ${
								i === CURRENT ? "hl-sunken font-medium" : i < CURRENT ? "" : "hl-t3"
							}`}
						>
							<span
								className={`hl-tnum flex size-6 shrink-0 items-center justify-center rounded-full text-xs ${
									i < CURRENT ? "bg-(--h-blue) text-(color:--h-bg)" : i === CURRENT ? "border border-(color:--h-blue) text-(color:--h-blue)" : "border border-(color:--h-line-strong)"
								}`}
							>
								{i < CURRENT ? <Icon icon={Tick02Icon} className="size-4" /> : i + 1}
							</span>
							{label}
						</li>
					))}
				</ol>

				<section aria-labelledby="dt" className="min-w-0">
					<h2 id="dt" className="text-xl font-medium">Choose a date and time</h2>
					<p className="hl-desc mt-1 text-sm">Yellow fever vaccination at NAIA Terminal 3</p>

					<div className="mt-6 grid gap-8 md:grid-cols-[auto_1fr]">
						<div role="group" aria-label="December 2026" className="hl-surface w-full p-4 md:w-80">
							<p className="px-2 pb-2 font-medium">December 2026</p>
							<div className="hl-t3 grid grid-cols-7 text-center text-xs">
								{["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(d => <span key={d} className="py-2">{d}</span>)}
							</div>
							<div className="grid grid-cols-7 gap-1 text-center text-sm">
								{Array.from({ length: OFFSET }, (_, i) => <span key={`b${i}`} />)}
								{DAYS.map(d => {
									const closed = CLOSED.has(d)
									const picked = d === SELECTED_DAY

									return (
										<span
											key={d}
											aria-current={picked ? "date" : undefined}
											className={`hl-tnum flex h-10 items-center justify-center rounded-lg ${
												picked ? "bg-(--h-blue) font-medium text-(color:--h-bg)" : closed ? "hl-t3 line-through opacity-60" : "hl-row"
											}`}
										>
											{d}
										</span>
									)
								})}
							</div>
						</div>

						<div>
							<p className="font-medium">Monday, 14 December</p>
							<ul className="mt-4 grid gap-3 sm:grid-cols-2">
								{SLOTS.map(([time, left, cap]) => {
									const full = left === 0
									const picked = time === SELECTED

									return (
										<li
											key={time}
											className={`flex min-h-14 flex-col justify-center gap-2 rounded-lg border px-4 ${
												picked ? "hl-sunken border-(color:--h-blue)" : full ? "hl-t3 border-(color:--h-line)" : "hl-surface hl-row"
											}`}
										>
											<span className="flex items-baseline justify-between">
												<span className="hl-tnum font-medium">{time}</span>
												<span className="text-xs">{full ? "Full" : `${left} left`}</span>
											</span>
											<span className="h-1 rounded-full bg-(--h-sunken)">
												<span className="block h-1 rounded-full bg-(--h-bar)" style={{ width: `${((cap - left) / cap) * 100}%` }} />
											</span>
										</li>
									)
								})}
							</ul>
							<p className="hl-t2 mt-4 text-sm">
								No time that works? <Link href="#" className="hl-link">Ask for an expedite request</Link>
							</p>
						</div>
					</div>

					<div className="hl-line-t mt-8 flex justify-between pt-4">
						<Button type="button" variant="ghost" className="h-11">Back</Button>
						<Button type="button" className="h-11 px-6">Continue</Button>
					</div>
				</section>

				<aside aria-label="Booking summary" className="lg:col-span-2 xl:col-span-1 xl:sticky xl:top-6 xl:self-start">
					<div className="hl-surface p-5">
						<h2 className="text-lg font-medium">Your booking</h2>
						<dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
							<dt className="hl-t3">Service</dt><dd>Yellow fever vaccination</dd>
							<dt className="hl-t3">Station</dt><dd>NAIA Terminal 3</dd>
							<dt className="hl-t3">Date</dt><dd>Mon, 14 Dec 2026</dd>
							<dt className="hl-t3">Time</dt><dd className="hl-tnum">9:30 am</dd>
						</dl>
						<div className="hl-line-t mt-4 flex flex-col gap-2 pt-4 text-sm">
							<p className="flex justify-between"><span>Vaccination fee</span><span className="hl-tnum">PHP 700.00</span></p>
							<p className="flex justify-between"><span>Processing fee</span><span className="hl-tnum">PHP 100.00</span></p>
						</div>
						<p className="hl-line-t mt-4 flex items-baseline justify-between pt-4">
							<span className="font-medium">Total</span>
							<span className="hl-tnum text-2xl font-medium">PHP 800.00</span>
						</p>
						<p className="hl-t3 mt-4 text-xs leading-relaxed">Your slot is held after you confirm. Pay before the hold ends.</p>
					</div>
				</aside>
			</div>
		</ClientShell>
	)
}
