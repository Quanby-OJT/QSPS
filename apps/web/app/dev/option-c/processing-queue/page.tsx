import { Search01Icon } from "@hugeicons/core-free-icons"

import { StaffShell } from "../_parts/chrome"
import { Icon } from "../_parts/icon"

type Tone = "ok" | "warn" | "bad" | "info" | "mute"
type Row = { no: string; client: string; service: string; slot: string; status: string; tone: Tone; action?: string }

const GROUPS: readonly { title: string; rows: readonly Row[] }[] = [
	{
		title: "Waiting",
		rows: [
			{ no: "Q-014", client: "Juan dela Cruz", service: "Yellow fever vaccination", slot: "9:00 AM", status: "Arrived", tone: "warn", action: "Check in" },
			{ no: "Q-015", client: "Maria Lourdes Santos", service: "PE, Filipino national", slot: "9:00 AM", status: "Booked", tone: "info", action: "Check in" },
			{ no: "Q-016", client: "Kenji Watanabe", service: "PE, foreign national", slot: "9:30 AM", status: "Booked", tone: "info", action: "Check in" },
			{ no: "Q-017", client: "Paolo Garcia", service: "Polio vaccine", slot: "10:00 AM", status: "Booked", tone: "info", action: "Check in" },
		],
	},
	{
		title: "In assessment",
		rows: [
			{ no: "Q-011", client: "Grace Mendoza", service: "MMR vaccination", slot: "8:30 AM", status: "At lab", tone: "warn", action: "Open" },
			{ no: "Q-012", client: "Ramon Aquino", service: "PE, Filipino national", slot: "8:30 AM", status: "At X-ray", tone: "warn", action: "Open" },
			{ no: "Q-013", client: "Carmela Yu", service: "ICV re-issuance", slot: "8:45 AM", status: "With physician", tone: "warn", action: "Open" },
		],
	},
	{
		title: "Done today",
		rows: [
			{ no: "Q-008", client: "Teresa Bautista", service: "Yellow fever vaccination", slot: "8:00 AM", status: "Cleared", tone: "ok" },
			{ no: "Q-009", client: "Alvin Domingo", service: "PE, foreign national", slot: "8:00 AM", status: "Returned", tone: "bad", action: "Open" },
			{ no: "Q-010", client: "Daniel Cruz", service: "MMR vaccination", slot: "8:15 AM", status: "Cleared", tone: "ok" },
		],
	},
]

export default function ProcessingQueuePage() {
	return (
		<StaffShell activeHref="/processing">
			<div className="mx-auto flex max-w-7xl flex-col gap-4">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h1 className="oc-h text-2xl sm:text-3xl">Processing queue</h1>
						<p className="oc-t2 text-sm">Manila Airport (NAIA), Monday 7 December</p>
					</div>
					<label className="oc-pill cursor-pointer" style={{ gap: "0.75rem" }}>
						<input type="checkbox" role="switch" className="size-4" />
						Offline mode
					</label>
				</div>

				<div className="flex flex-wrap items-end gap-3">
					<div className="relative min-w-56 flex-1 sm:max-w-sm">
						<label htmlFor="q" className="oc-label">Search the queue</label>
						<Icon icon={Search01Icon} className="oc-t3 pointer-events-none absolute bottom-2.5 left-3 size-4" />
						<input id="q" placeholder="Name or queue number" className="oc-input" style={{ paddingLeft: "2.25rem" }} />
					</div>
					<div className="flex flex-wrap gap-2" role="group" aria-label="Status filter">
						<button type="button" className="oc-pill" aria-pressed="true">All 10</button>
						<button type="button" className="oc-pill" aria-pressed="false">Waiting 4</button>
						<button type="button" className="oc-pill" aria-pressed="false">In assessment 3</button>
						<button type="button" className="oc-pill" aria-pressed="false">Done 3</button>
					</div>
				</div>

				{GROUPS.map(g => (
					<section key={g.title} className="oc-card overflow-hidden" aria-label={g.title}>
						<h2 className="oc-h flex items-center gap-2 px-3 py-2 text-base">
							{g.title} <span className="oc-chip oc-chip-mute">{g.rows.length}</span>
						</h2>
						<div className="overflow-x-auto">
							<table className="oc-table">
								<thead>
									<tr>
										<th scope="col">No.</th>
										<th scope="col">Client</th>
										<th scope="col">Service</th>
										<th scope="col">Slot</th>
										<th scope="col">Status</th>
										<th scope="col"><span className="sr-only">Action</span></th>
									</tr>
								</thead>
								<tbody>
									{g.rows.map(r => (
										<tr key={r.no}>
											<td className="oc-mono font-bold">{r.no}</td>
											<td>{r.client}</td>
											<td className="oc-t2">{r.service}</td>
											<td className="oc-mono">{r.slot}</td>
											<td><span className={`oc-chip oc-chip-${r.tone}`}>{r.status}</span></td>
											<td className="text-right">
												{r.action && <button type="button" className="oc-btn" style={{ minHeight: 28, padding: "0 0.75rem" }}>{r.action}</button>}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</section>
				))}
			</div>
		</StaffShell>
	)
}
