import { Search01Icon, UserAdd01Icon } from "@hugeicons/core-free-icons"

import { StaffBar } from "../_parts/chrome"
import { Icon } from "../_parts/icon"
import { PageEnter } from "../_parts/motion"

type User = {
	name: string
	email: string
	type: "Staff" | "Client"
	status: "Active" | "Disabled" | "Deleted"
	roles: string
}

const USERS: readonly User[] = [
	{
		name: "Marites Reyes",
		email: "marites.reyes@boq.gov.ph",
		type: "Staff",
		status: "Active",
		roles: "Super Admin",
	},
	{
		name: "Daniel Cruz",
		email: "daniel.cruz@boq.gov.ph",
		type: "Staff",
		status: "Active",
		roles: "Module Admin",
	},
	{
		name: "Liza Fernandez",
		email: "liza.fernandez@boq.gov.ph",
		type: "Staff",
		status: "Active",
		roles: "Processing Officer",
	},
	{
		name: "Ramon Aquino",
		email: "ramon.aquino@boq.gov.ph",
		type: "Staff",
		status: "Disabled",
		roles: "Cashier",
	},
	{
		name: "Teresa Bautista",
		email: "teresa.bautista@boq.gov.ph",
		type: "Staff",
		status: "Active",
		roles: "Collecting Officer, Cashier",
	},
	{
		name: "Alvin Domingo",
		email: "alvin.domingo@boq.gov.ph",
		type: "Staff",
		status: "Active",
		roles: "Auditor",
	},
	{
		name: "Carmela Yu",
		email: "carmela.yu@boq.gov.ph",
		type: "Staff",
		status: "Active",
		roles: "Processing Officer",
	},
	{
		name: "Juan dela Cruz",
		email: "juan.delacruz@example.ph",
		type: "Client",
		status: "Active",
		roles: "Client",
	},
	{
		name: "Maria Lourdes Santos",
		email: "mlsantos@example.ph",
		type: "Client",
		status: "Active",
		roles: "Client",
	},
	{
		name: "Kenji Watanabe",
		email: "k.watanabe@example.jp",
		type: "Client",
		status: "Active",
		roles: "Client",
	},
	{
		name: "Grace Mendoza",
		email: "grace.mendoza@example.ph",
		type: "Client",
		status: "Deleted",
		roles: "Client",
	},
	{
		name: "Paolo Garcia",
		email: "paolo.garcia@example.ph",
		type: "Client",
		status: "Active",
		roles: "Client",
	},
]

const TONE = { Active: "ok", Disabled: "mute", Deleted: "bad" } as const
const SELECTED = "Liza Fernandez"
const initials = (name: string) =>
	name
		.split(" ")
		.map(p => p[0])
		.slice(0, 2)
		.join("")

export default function UserManagementPage() {
	return (
		<div className="od-dense">
			<StaffBar active="users" />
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
								User Management
							</h1>
							<p className="od-dim">Accounts, roles and the stations each role covers.</p>
						</div>
						<button type="button" className="od-btn od-btn-blue">
							<Icon icon={UserAdd01Icon} /> Add staff user
						</button>
					</div>

					<nav data-enter aria-label="Sections" style={{ display: "flex", gap: "0.5rem" }}>
						<span className="od-pill" aria-current="page">
							Users
						</span>
						<span className="od-pill">Roles</span>
					</nav>

					<div data-enter className="od-manifest">
						<section aria-label="Users" className="od-card" style={{ minWidth: 0 }}>
							<div className="od-filters">
								<div style={{ position: "relative" }}>
									<label htmlFor="q" className="od-label">
										Search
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
										placeholder="Name or email"
										className="od-input"
										style={{ paddingLeft: "2.5rem" }}
									/>
								</div>
								<div>
									<label htmlFor="type" className="od-label">
										Type
									</label>
									<select id="type" className="od-input" defaultValue="all">
										<option value="all">All</option>
										<option>Staff</option>
										<option>Client</option>
									</select>
								</div>
								<div>
									<label htmlFor="status" className="od-label">
										Status
									</label>
									<select id="status" className="od-input" defaultValue="all">
										<option value="all">All</option>
										<option>Active</option>
										<option>Disabled</option>
										<option>Deleted</option>
									</select>
								</div>
							</div>
							<div className="od-scroll" data-lenis-prevent>
								<table className="od-table">
									<thead>
										<tr>
											<th scope="col">Name</th>
											<th scope="col">Email</th>
											<th scope="col">Type</th>
											<th scope="col">Roles</th>
											<th scope="col">Status</th>
										</tr>
									</thead>
									<tbody>
										{USERS.map(u => (
											<tr key={u.email} aria-selected={u.name === SELECTED}>
												<td>
													<span
														style={{
															display: "flex",
															alignItems: "center",
															gap: "0.5rem",
															fontWeight: 700,
														}}
													>
														<span className="od-avatar" aria-hidden>
															{initials(u.name)}
														</span>
														{u.name}
													</span>
												</td>
												<td className="od-dim">{u.email}</td>
												<td>{u.type}</td>
												<td>{u.roles}</td>
												<td>
													<span className={`od-chip od-chip-${TONE[u.status]}`}>{u.status}</span>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
							<p className="od-dim" style={{ padding: "0.75rem 1.25rem", fontSize: "0.8125rem" }}>
								12 of 12 accounts. Sample data.
							</p>
						</section>

						<aside
							aria-label="Selected user"
							className="od-card"
							style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}
						>
							<div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
								<span
									className="od-avatar"
									style={{ width: "3rem", height: "3rem", fontSize: "1.0625rem" }}
									aria-hidden
								>
									LF
								</span>
								<div>
									<h2 className="od-h3">{SELECTED}</h2>
									<p className="od-dim" style={{ fontSize: "0.875rem" }}>
										liza.fernandez@boq.gov.ph
									</p>
								</div>
							</div>
							<dl
								style={{
									display: "grid",
									gridTemplateColumns: "6.5rem 1fr",
									rowGap: "0.625rem",
									fontSize: "0.9375rem",
								}}
							>
								<dt className="od-dim">Type</dt>
								<dd>Staff</dd>
								<dt className="od-dim">Role</dt>
								<dd>Processing Officer</dd>
								<dt className="od-dim">Station</dt>
								<dd>Manila Airport (NAIA)</dd>
								<dt className="od-dim">Two-factor</dt>
								<dd>
									<span className="od-chip od-chip-ok">On</span>
								</dd>
								<dt className="od-dim">Status</dt>
								<dd>
									<span className="od-chip od-chip-ok">Active</span>
								</dd>
							</dl>
							<div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
								<button type="button" className="od-btn od-btn-blue">
									Change role
								</button>
								<button type="button" className="od-btn od-btn-ghost">
									Disable
								</button>
							</div>
						</aside>
					</div>
				</main>
			</PageEnter>
		</div>
	)
}
