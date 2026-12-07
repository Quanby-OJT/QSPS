import { Search01Icon, UserAdd01Icon } from "@hugeicons/core-free-icons"

import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { StatusBadge, type StatusTone } from "@/core/components/ui/status-badge"

import { StaffShell } from "../_parts/chrome"
import { Icon } from "../_parts/icon"
import { Pick } from "../_parts/pick"

type User = { name: string; email: string; type: "Staff" | "Client"; status: string; tone: StatusTone; roles: string }

const USERS: readonly User[] = [
	{ name: "Marites Reyes", email: "marites.reyes@boq.gov.ph", type: "Staff", status: "Active", tone: "success", roles: "Super Admin" },
	{ name: "Daniel Cruz", email: "daniel.cruz@boq.gov.ph", type: "Staff", status: "Active", tone: "success", roles: "Module Admin" },
	{ name: "Liza Fernandez", email: "liza.fernandez@boq.gov.ph", type: "Staff", status: "Active", tone: "success", roles: "Processing Officer" },
	{ name: "Ramon Aquino", email: "ramon.aquino@boq.gov.ph", type: "Staff", status: "Disabled", tone: "neutral", roles: "Cashier" },
	{ name: "Teresa Bautista", email: "teresa.bautista@boq.gov.ph", type: "Staff", status: "Active", tone: "success", roles: "Collecting Officer, Cashier" },
	{ name: "Alvin Domingo", email: "alvin.domingo@boq.gov.ph", type: "Staff", status: "Active", tone: "success", roles: "Auditor" },
	{ name: "Carmela Yu", email: "carmela.yu@boq.gov.ph", type: "Staff", status: "Active", tone: "success", roles: "Processing Officer" },
	{ name: "Juan dela Cruz", email: "juan.delacruz@example.ph", type: "Client", status: "Active", tone: "success", roles: "Client" },
	{ name: "Maria Lourdes Santos", email: "mlsantos@example.ph", type: "Client", status: "Active", tone: "success", roles: "Client" },
	{ name: "Kenji Watanabe", email: "k.watanabe@example.jp", type: "Client", status: "Active", tone: "success", roles: "Client" },
	{ name: "Grace Mendoza", email: "grace.mendoza@example.ph", type: "Client", status: "Deleted", tone: "destructive", roles: "Client" },
	{ name: "Paolo Garcia", email: "paolo.garcia@example.ph", type: "Client", status: "Active", tone: "success", roles: "Client" },
]

const initials = (name: string) => name.split(" ").map(p => p[0]).slice(0, 2).join("")

export default function UserManagementPage() {
	return (
		<StaffShell activeHref="/user-management" title="User Management">
			<div className="mx-auto flex max-w-7xl flex-col gap-6">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div>
						<h1 className="text-2xl font-medium tracking-tight sm:text-3xl">User Management</h1>
						<p className="hl-desc mt-1 text-sm">Accounts, roles and the stations each role covers.</p>
					</div>
					<Button type="button" className="h-11 gap-2 px-4">
						<Icon icon={UserAdd01Icon} /> Add staff user
					</Button>
				</div>

				<nav aria-label="Sections" className="flex gap-1">
					<span className="hl-nav" aria-current="page">Users</span>
					<span className="hl-nav">Roles</span>
				</nav>

				<div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
					<section aria-label="Users" className="hl-surface min-w-0">
						<div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_10rem_10rem]">
							<div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-1">
								<Label htmlFor="q">Search</Label>
								<div className="relative">
									<Icon icon={Search01Icon} className="hl-t3 pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
									<Input id="q" placeholder="Name or email" className="h-10 pl-10" />
								</div>
							</div>
							<Pick label="Role" defaultValue="all" items={{ all: "All roles", "Super Admin": "Super Admin", "Module Admin": "Module Admin", "Processing Officer": "Processing Officer", Cashier: "Cashier", Client: "Client" }} />
							<Pick label="Status" defaultValue="all" items={{ all: "All statuses", active: "Active", disabled: "Disabled", deleted: "Deleted" }} />
							<Pick label="Account type" defaultValue="all" items={{ all: "Staff and clients", staff: "Staff", client: "Client" }} />
						</div>
						<div className="hl-scroll">
							<table className="hl-table">
								<thead>
									<tr><th className="pl-4">User</th><th>Type</th><th>Status</th><th className="pr-4">Roles</th></tr>
								</thead>
								<tbody>
									{USERS.map((u, i) => (
										<tr key={u.email} aria-selected={i === 2}>
											<td className="py-2 pl-4">
												<span className="flex items-center gap-3">
													<Avatar className="size-8"><AvatarFallback className="text-xs">{initials(u.name)}</AvatarFallback></Avatar>
													<span className="flex flex-col leading-snug">
														<span className="font-medium">{u.name}</span>
														<span className="hl-t3 text-xs">{u.email}</span>
													</span>
												</span>
											</td>
											<td>{u.type}</td>
											<td><StatusBadge tone={u.tone}>{u.status}</StatusBadge></td>
											<td className="hl-t2 whitespace-normal pr-4">{u.roles}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</section>

					<aside aria-label="Selected user" className="hl-surface flex h-fit flex-col gap-6 p-5 xl:sticky xl:top-6">
						<div className="flex items-center gap-3">
							<Avatar className="size-12"><AvatarFallback>LF</AvatarFallback></Avatar>
							<div className="leading-snug">
								<h2 className="text-lg font-medium">Liza Fernandez</h2>
								<p className="hl-t2 text-sm">liza.fernandez@boq.gov.ph</p>
							</div>
						</div>
						<StatusBadge tone="success">Active</StatusBadge>

						<section aria-labelledby="roles-h" className="hl-line-t flex flex-col gap-2 pt-6">
							<h3 id="roles-h" className="text-sm font-medium">Roles</h3>
							<p className="flex min-h-10 items-center justify-between text-sm">Processing Officer <span className="hl-link">Remove</span></p>
							<Pick label="Assign role" defaultValue="none" items={{ none: "Choose a role", Cashier: "Cashier", "Collecting Officer": "Collecting Officer" }} className="mt-2" />
						</section>

						<section aria-labelledby="scope-h" className="hl-line-t flex flex-col gap-2 pt-6">
							<h3 id="scope-h" className="text-sm font-medium">Scope</h3>
							<p className="hl-t3 text-sm">This role sees only the service categories and locations listed here.</p>
							<ul className="text-sm">
								<li className="hl-line-t flex min-h-10 items-center justify-between">Vaccination, NAIA Terminal 3 <span className="hl-link">Remove</span></li>
								<li className="hl-line-t flex min-h-10 items-center justify-between">Physical examination, NAIA Terminal 3 <span className="hl-link">Remove</span></li>
							</ul>
						</section>

						<Button type="button" variant="outline" className="h-11">Disable account</Button>
					</aside>
				</div>
			</div>
		</StaffShell>
	)
}
