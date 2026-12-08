import { Search01Icon } from "@hugeicons/core-free-icons"

import CountUp from "../_parts/CountUp"

import { StaffBar } from "../_parts/chrome"
import { Icon } from "../_parts/icon"
import { PageEnter } from "../_parts/motion"

type Tone = "ok" | "warn" | "bad" | "info" | "mute"
type Row = {
	no: string
	client: string
	service: string
	slot: string
	status: string
	tone: Tone
	action?: string
}

const GROUPS: readonly { title: string; rows: readonly Row[] }[] = [
	{
		title: "Waiting",
		rows: [
			{
				no: "Q-014",
				client: "Juan dela Cruz",
				service: "Yellow fever vaccination",
				slot: "9:00 AM",
				status: "Arrived",
				tone: "warn",
				action: "Check in",
			},
			{
				no: "Q-015",
				client: "Maria Lourdes Santos",
				service: "PE, Filipino national",
				slot: "9:00 AM",
				status: "Booked",
				tone: "info",
				action: "Check in",
			},
			{
				no: "Q-016",
				client: "Kenji Watanabe",
				service: "PE, foreign national",
				slot: "9:30 AM",
				status: "Booked",
				tone: "info",
				action: "Check in",
			},
			{
				no: "Q-017",
				client: "Paolo Garcia",
				service: "Polio vaccine",
				slot: "10:00 AM",
				status: "Booked",
				tone: "info",
				action: "Check in",
			},
		],
	},
	{
		title: "In assessment",
		rows: [
			{
				no: "Q-011",
				client: "Grace Mendoza",
				service: "MMR vaccination",
				slot: "8:30 AM",
				status: "At lab",
				tone: "warn",
				action: "Open",
			},
			{
				no: "Q-012",
				client: "Ramon Aquino",
				service: "PE, Filipino national",
				slot: "8:30 AM",
				status: "At X-ray",
				tone: "warn",
				action: "Open",
			},
			{
				no: "Q-013",
				client: "Carmela Yu",
				service: "ICV re-issuance",
				slot: "8:45 AM",
				status: "With physician",
				tone: "warn",
				action: "Open",
			},
		],
	},
	{
		title: "Done today",
		rows: [
			{
				no: "Q-008",
				client: "Teresa Bautista",
				service: "Yellow fever vaccination",
				slot: "8:00 AM",
				status: "Cleared",
				tone: "ok",
			},
			{
				no: "Q-009",
				client: "Alvin Domingo",
				service: "PE, foreign national",
				slot: "8:00 AM",
				status: "Returned",
				tone: "bad",
				action: "Open",
			},
			{
				no: "Q-010",
				client: "Daniel Cruz",
				service: "MMR vaccination",
				slot: "8:15 AM",
				status: "Cleared",
				tone: "ok",
			},
		],
	},
]

export default function ProcessingQueuePage() {
	return (
		<div className="od-dense">
			<StaffBar active="queue" />
			<PageEnter>
				<main
					className="od-wrap"
					style={{
						width: "min(100% - 2rem, 88rem)",
						paddingBlock: "1.5rem 4rem",
						display: "flex",
						flexDirection: "column",
						gap: "1rem",
					}}
				>
					<div
						data-enter
						style={{
							display: "flex",
							flexWrap: "wrap",
							alignItems: "flex-end",
							justifyContent: "space-between",
							gap: "0.75rem",
						}}
					>
						<div>
							<h1 className="od-h2" style={{ fontSize: "clamp(1.75rem, 3vw, 2.25rem)" }}>
								Processing queue
							</h1>
							<p className="od-dim">Manila Airport (NAIA), Monday 7 December</p>
						</div>
						<label className="od-pill" style={{ gap: "0.75rem", cursor: "pointer" }}>
							<input type="checkbox" role="switch" style={{ width: "1rem", height: "1rem" }} />
							Offline mode
						</label>
					</div>

					<dl data-enter className="od-tiles">
						{GROUPS.map(g => (
							<div key={g.title} className="od-tile">
								<dd className="od-tile-n od-num">
									<CountUp to={g.rows.length} duration={0.8} />
								</dd>
								<dt style={{ fontWeight: 700 }}>{g.title}</dt>
							</div>
						))}
					</dl>

					<div
						data-enter
						style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "0.75rem" }}
					>
						<div style={{ position: "relative", flex: "1 1 14rem", maxWidth: "24rem" }}>
							<label htmlFor="q" className="od-label">
								Search the queue
							</label>
							<span
								style={{
									position: "absolute",
									left: "0.75rem",
									bottom: "0.6rem",
									color: "var(--e-ink-3)",
									pointerEvents: "none",
								}}
							>
								<Icon icon={Search01Icon} />
							</span>
							<input
								id="q"
								placeholder="Name or queue number"
								className="od-input"
								style={{ paddingLeft: "2.5rem" }}
							/>
						</div>
						<div
							role="group"
							aria-label="Status filter"
							style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}
						>
							<button type="button" className="od-pill" aria-pressed="true">
								All 10
							</button>
							<button type="button" className="od-pill" aria-pressed="false">
								Waiting 4
							</button>
							<button type="button" className="od-pill" aria-pressed="false">
								In assessment 3
							</button>
							<button type="button" className="od-pill" aria-pressed="false">
								Done 3
							</button>
						</div>
					</div>

					{GROUPS.map(g => (
						<section key={g.title} data-enter className="od-card" aria-label={g.title}>
							<h2 className="od-card-h">
								{g.title} <span className="od-chip od-chip-mute">{g.rows.length}</span>
							</h2>
							<div className="od-scroll" data-lenis-prevent>
								<table className="od-table">
									<thead>
										<tr>
											<th scope="col">No.</th>
											<th scope="col">Client</th>
											<th scope="col">Service</th>
											<th scope="col">Slot</th>
											<th scope="col">Status</th>
											<th scope="col">
												<span className="od-sr">Action</span>
											</th>
										</tr>
									</thead>
									<tbody>
										{g.rows.map(r => (
											<tr key={r.no}>
												<td className="od-num" style={{ fontWeight: 700 }}>
													{r.no}
												</td>
												<td>{r.client}</td>
												<td className="od-dim">{r.service}</td>
												<td className="od-num">{r.slot}</td>
												<td>
													<span className={`od-chip od-chip-${r.tone}`}>{r.status}</span>
												</td>
												<td style={{ textAlign: "right" }}>
													{r.action && (
														<button
															type="button"
															className="od-btn"
															style={{ minHeight: 30, padding: "0 0.75rem" }}
														>
															{r.action}
														</button>
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</section>
					))}
				</main>
			</PageEnter>
		</div>
	)
}
