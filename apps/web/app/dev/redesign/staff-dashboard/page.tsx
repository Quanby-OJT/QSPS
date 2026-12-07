import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { StatusBadge, type StatusTone } from "@/core/components/ui/status-badge"

import { StaffShell } from "../_parts/chrome"

const TODAY = [
	["Booked", "148", "+12 vs last Monday"],
	["Checked in", "96", "65% of booked"],
	["Awaiting head approval", "7", "2 more than yesterday"],
	["Payment exceptions", "3", "1 fewer than yesterday"],
] as const

type Row = { time: string; ref: string; client: string; service: string; status: string; tone: StatusTone }

const HOURS: readonly { hour: string; booked: number; capacity: number; rows: readonly Row[] }[] = [
	{
		hour: "9:00 am", booked: 24, capacity: 30,
		rows: [
			{ time: "9:00", ref: "QSPS-004118", client: "Rosario Tan", service: "PE, Filipino national", status: "Completed", tone: "success" },
			{ time: "9:15", ref: "QSPS-004122", client: "Edgar Lim", service: "Polio vaccine", status: "Completed", tone: "success" },
			{ time: "9:30", ref: "QSPS-004127", client: "Juan dela Cruz", service: "Yellow fever", status: "In assessment", tone: "info" },
			{ time: "9:30", ref: "QSPS-004131", client: "Maria Lourdes Santos", service: "PE, Filipino national", status: "Checked in", tone: "success" },
		],
	},
	{
		hour: "10:00 am", booked: 27, capacity: 30,
		rows: [
			{ time: "10:00", ref: "QSPS-004135", client: "Kenji Watanabe", service: "PE, foreign national", status: "Awaiting head approval", tone: "warning" },
			{ time: "10:15", ref: "QSPS-004140", client: "Angelica Ramos", service: "Certificate, COVID-19", status: "Booked", tone: "neutral" },
			{ time: "10:30", ref: "QSPS-004142", client: "Ramon Villanueva", service: "ICV re-issuance", status: "Booked", tone: "neutral" },
			{ time: "10:45", ref: "QSPS-004147", client: "Grace Mendoza", service: "MMR vaccination", status: "Payment exception", tone: "destructive" },
		],
	},
	{
		hour: "11:00 am", booked: 18, capacity: 30,
		rows: [
			{ time: "11:00", ref: "QSPS-004150", client: "Paolo Garcia", service: "Seminar, Food Safety", status: "Booked", tone: "neutral" },
			{ time: "11:15", ref: "QSPS-004153", client: "Beatriz Navarro", service: "Yellow fever", status: "Booked", tone: "neutral" },
			{ time: "11:30", ref: "QSPS-004158", client: "Hiroshi Mori", service: "PE, foreign national", status: "Booked", tone: "neutral" },
		],
	},
]

const NEEDS_YOU = [
	["Expedite requests", "2 waiting for a time"],
	["Payment exceptions", "3 late or duplicate"],
	["Change approvals", "1 held for Super Admin"],
] as const

const CHANNELS = [
	["Online", 61],
	["Cashier", 28],
	["Kiosk", 11],
] as const

export default function StaffDashboardPage() {
	return (
		<StaffShell activeHref="/dashboard" title="Dashboard">
			<div className="mx-auto flex max-w-7xl flex-col gap-8">
				<h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Today, 7 December</h1>

				<section aria-label="Today in numbers" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
					{TODAY.map(([label, n, change]) => (
						<div key={label} className="hl-surface p-5">
							<p className="hl-t2 text-sm">{label}</p>
							<p className="hl-tnum mt-2 text-3xl font-medium">{n}</p>
							<p className="hl-t3 mt-1 text-xs">{change}</p>
						</div>
					))}
				</section>

				<div className="grid gap-8 xl:grid-cols-[1fr_22rem]">
					<section aria-labelledby="queue" className="hl-surface min-w-0 p-5 sm:p-6">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<h2 id="queue" className="text-lg font-medium">Processing queue</h2>
							<span className="hl-link text-sm">Open Processing</span>
						</div>
						<div className="hl-scroll mt-4">
							<div className="min-w-[36rem]">
								{HOURS.map((block, bi) => (
									<div key={block.hour}>
										<div className="flex items-center gap-4 pb-2 pt-4">
											<h3 className="hl-t3 hl-tnum w-20 shrink-0 text-xs">{block.hour}</h3>
											<div className="h-1 flex-1 rounded-full bg-(--h-sunken)" role="img" aria-label={`${block.booked} of ${block.capacity} booked`}>
												<div className="h-1 rounded-full bg-(--h-bar)" style={{ width: `${(block.booked / block.capacity) * 100}%` }} />
											</div>
											<span className="hl-t3 hl-tnum text-xs">{block.booked}/{block.capacity}</span>
										</div>
										{block.rows.map((row, ri) => (
											<div key={row.ref}>
												{bi === 0 && ri === 3 ? (
													<div className="flex items-center gap-3 py-1" role="separator" aria-label="Now, 9:41 am">
														<span className="hl-tnum w-20 shrink-0 text-xs font-medium text-(color:--h-blue)">Now 9:41</span>
														<span className="h-px flex-1 bg-(--h-blue)" />
													</div>
												) : null}
												<div className={`hl-row grid min-h-12 grid-cols-[5rem_8rem_1fr_10rem] items-center gap-4 text-sm ${bi === 0 && ri === 2 ? "hl-sunken" : ""}`}>
													<span className="hl-tnum">{row.time}</span>
													<span className="hl-mono hl-t2 text-xs">{row.ref}</span>
													<span className="min-w-0 truncate"><span className="font-medium">{row.client}</span> <span className="hl-t3">{row.service}</span></span>
													<StatusBadge tone={row.tone}>{row.status}</StatusBadge>
												</div>
											</div>
										))}
									</div>
								))}
							</div>
						</div>
					</section>

					<aside className="flex flex-col gap-8" aria-label="Side panel">
						<section aria-labelledby="sel" className="hl-surface p-5">
							<h2 id="sel" className="text-lg font-medium">Selected booking</h2>
							<div className="mt-4 flex items-center gap-3">
								<Avatar className="size-10"><AvatarFallback>JC</AvatarFallback></Avatar>
								<div className="leading-snug">
									<p className="font-medium">Juan dela Cruz</p>
									<p className="hl-mono hl-t3 text-xs">QSPS-004127</p>
								</div>
							</div>
							<dl className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3 text-sm">
								<dt className="hl-t3">Service</dt><dd>Yellow fever vaccination</dd>
								<dt className="hl-t3">Slot</dt><dd className="hl-tnum">9:30 am today</dd>
								<dt className="hl-t3">Payment</dt><dd><StatusBadge tone="success">Paid</StatusBadge></dd>
								<dt className="hl-t3">Stage</dt><dd><StatusBadge tone="info">In assessment</StatusBadge></dd>
							</dl>
						</section>

						<section aria-labelledby="needs" className="hl-surface p-5">
							<h2 id="needs" className="text-lg font-medium">Needs you</h2>
							<ul className="mt-2">
								{NEEDS_YOU.map(([title, note]) => (
									<li key={title} className="hl-line-b flex min-h-12 items-center justify-between gap-4 text-sm last:border-b-0">
										<span className="font-medium">{title}</span>
										<span className="hl-t3 text-right">{note}</span>
									</li>
								))}
							</ul>
						</section>

						<section aria-labelledby="chan" className="hl-surface p-5">
							<h2 id="chan" className="text-lg font-medium">Payments by channel</h2>
							<ul className="mt-4 flex flex-col gap-4">
								{CHANNELS.map(([name, pct], i) => (
									<li key={name} className="text-sm">
										<p className="flex justify-between"><span>{name}</span><span className="hl-tnum hl-t2">{pct}%</span></p>
										<div className="mt-2 h-1 rounded-full bg-(--h-sunken)">
											<div className={`h-1 rounded-full ${i === 0 ? "bg-(--h-blue)" : "bg-(--h-bar)"}`} style={{ width: `${pct}%` }} />
										</div>
									</li>
								))}
							</ul>
						</section>
					</aside>
				</div>
			</div>
		</StaffShell>
	)
}
