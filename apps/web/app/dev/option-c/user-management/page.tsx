import { Search01Icon, UserAdd01Icon } from "@hugeicons/core-free-icons"

import { StaffShell } from "../_parts/chrome"
import { Icon } from "../_parts/icon"

type User = { name: string; email: string; type: "Staff" | "Client"; status: string; tone: "ok" | "mute" | "bad"; roles: string }

const USERS: readonly User[] = [
	{ name: "Marites Reyes", email: "marites.reyes@boq.gov.ph", type: "Staff", status: "Active", tone: "ok", roles: "Super Admin" },
	{ name: "Daniel Cruz", email: "daniel.cruz@boq.gov.ph", type: "Staff", status: "Active", tone: "ok", roles: "Module Admin" },
	{ name: "Liza Fernandez", email: "liza.fernandez@boq.gov.ph", type: "Staff", status: "Active", tone: "ok", roles: "Processing Officer" },
	{ name: "Ramon Aquino", email: "ramon.aquino@boq.gov.ph", type: "Staff", status: "Disabled", tone: "mute", roles: "Cashier" },
	{ name: "Teresa Bautista", email: "teresa.bautista@boq.gov.ph", type: "Staff", status: "Active", tone: "ok", roles: "Collecting Officer, Cashier" },
	{ name: "Alvin Domingo", email: "alvin.domingo@boq.gov.ph", type: "Staff", status: "Active", tone: "ok", roles: "Auditor" },
	{ name: "Carmela Yu", email: "carmela.yu@boq.gov.ph", type: "Staff", status: "Active", tone: "ok", roles: "Processing Officer" },
	{ name: "Juan dela Cruz", email: "juan.delacruz@example.ph", type: "Client", status: "Active", tone: "ok", roles: "Client" },
	{ name: "Maria Lourdes Santos", email: "mlsantos@example.ph", type: "Client", status: "Active", tone: "ok", roles: "Client" },
	{ name: "Kenji Watanabe", email: "k.watanabe@example.jp", type: "Client", status: "Active", tone: "ok", roles: "Client" },
	{ name: "Grace Mendoza", email: "grace.mendoza@example.ph", type: "Client", status: "Deleted", tone: "bad", roles: "Client" },
	{ name: "Paolo Garcia", email: "paolo.garcia@example.ph", type: "Client", status: "Active", tone: "ok", roles: "Client" },
]

const SELECTED = "Liza Fernandez"
const initials = (name: string) => name.split(" ").map(p => p[0]).slice(0, 2).join("")

export default function UserManagementPage() {
	return (
		<StaffShell activeHref="/user-management">
			<div className="mx-auto flex max-w-7xl flex-col gap-4">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h1 className="oc-h text-2xl sm:text-3xl">User Management</h1>
						<p className="oc-t2 text-sm">Accounts, roles and the stations each role covers.</p>
					</div>
					<button type="button" className="oc-btn"><Icon icon={UserAdd01Icon} className="size-4" /> Add staff user</button>
				</div>

				<nav aria-label="Sections" className="flex gap-2">
					<span className="oc-pill" aria-current="page">Users</span>
					<span className="oc-pill">Roles</span>
				</nav>

				<div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
					<section aria-label="Users" className="oc-card min-w-0 overflow-hidden">
						<div className="grid gap-3 p-3 sm:grid-cols-[1fr_9rem_9rem]">
							<div className="relative">
								<label htmlFor="q" className="oc-label">Search</label>
								<Icon icon={Search01Icon} className="oc-t3 pointer-events-none absolute bottom-2.5 left-3 size-4" />
								<input id="q" placeholder="Name or email" className="oc-input" style={{ paddingLeft: "2.25rem" }} />
							</div>
							<div>
								<label htmlFor="type" className="oc-label">Type</label>
								<select id="type" className="oc-input" defaultValue="all">
									<option value="all">All</option>
									<option>Staff</option>
									<option>Client</option>
								</select>
							</div>
							<div>
								<label htmlFor="status" className="oc-label">Status</label>
								<select id="status" className="oc-input" defaultValue="all">
									<option value="all">All</option>
									<option>Active</option>
									<option>Disabled</option>
									<option>Deleted</option>
								</select>
							</div>
						</div>
						<div className="overflow-x-auto">
							<table className="oc-table">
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
												<span className="flex items-center gap-2 font-bold">
													<span className="flex size-6 items-center justify-center rounded-full text-[0.625rem]" style={{ background: "var(--c-blue-soft)", color: "var(--c-blue)" }} aria-hidden>{initials(u.name)}</span>
													{u.name}
												</span>
											</td>
											<td className="oc-t2">{u.email}</td>
											<td>{u.type}</td>
											<td>{u.roles}</td>
											<td><span className={`oc-chip oc-chip-${u.tone}`}>{u.status}</span></td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
						<p className="oc-t3 px-3 py-2 text-xs">12 of 12 accounts. Sample data.</p>
					</section>

					<aside aria-label="Selected user" className="oc-card flex flex-col gap-3 p-4 xl:self-start">
						<div className="flex items-center gap-3">
							<span className="oc-h flex size-12 items-center justify-center rounded-full text-lg" style={{ background: "var(--c-blue-soft)", color: "var(--c-blue)" }} aria-hidden>LF</span>
							<div>
								<h2 className="oc-h text-lg">{SELECTED}</h2>
								<p className="oc-t2 text-sm">liza.fernandez@boq.gov.ph</p>
							</div>
						</div>
						<dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
							<dt className="oc-t3">Type</dt><dd>Staff</dd>
							<dt className="oc-t3">Role</dt><dd>Processing Officer</dd>
							<dt className="oc-t3">Station</dt><dd>Manila Airport (NAIA)</dd>
							<dt className="oc-t3">Two-factor</dt><dd><span className="oc-chip oc-chip-ok">On</span></dd>
							<dt className="oc-t3">Status</dt><dd><span className="oc-chip oc-chip-ok">Active</span></dd>
						</dl>
						<div className="flex flex-wrap gap-2">
							<button type="button" className="oc-btn">Change role</button>
							<button type="button" className="oc-btn oc-btn-ghost">Disable</button>
						</div>
					</aside>
				</div>
			</div>
		</StaffShell>
	)
}
