import {
	Activity01Icon,
	Alert02Icon,
	Analytics01Icon,
	Calendar01Icon,
	CalendarAdd01Icon,
	Certificate01Icon,
	ChartBarLineIcon,
	ChartLineData01Icon,
	CloudSavingDone01Icon,
	ComputerIcon,
	CreditCardIcon,
	DashboardSquare01Icon,
	FileEditIcon,
	FileExportIcon,
	FileImportIcon,
	FileSearchIcon,
	FlashIcon,
	GitPullRequestIcon,
	Invoice01Icon,
	LegalDocument01Icon,
	ListViewIcon,
	Location01Icon,
	Megaphone01Icon,
	Money03Icon,
	MoneyReceiveCircleIcon,
	Search01Icon,
	SecurityCheckIcon,
	ServiceIcon,
	ShieldKeyIcon,
	StarIcon,
	Task01Icon,
	TeacherIcon,
	Timer01Icon,
	UserAdd01Icon,
	UserSettings01Icon,
	Wallet01Icon,
} from "@hugeicons/core-free-icons"
import { type IconSvgElement } from "@hugeicons/react"

import { type PermissionName } from "@repo/contracts"

import { canAccess, type AccessProfile, type RoleRequirement } from "./access"

type DashboardHref = `/${string}`

export interface DashboardNavItem {
	label: string
	href: DashboardHref
	icon: IconSvgElement
	section?: string
	requiredPermission?: PermissionName | readonly PermissionName[]
	requiredRole?: RoleRequirement
	/** UI-3: table and report pages use the wider workspace container; forms stay narrow. */
	wide?: boolean
}

export const navItems: readonly DashboardNavItem[] = [
	{
		label: "Dashboard",
		href: "/dashboard",
		icon: DashboardSquare01Icon,
	},
	{
		label: "Book an appointment",
		href: "/book",
		icon: CalendarAdd01Icon,
		requiredPermission: "bookings.own:create",
	},
	{
		// BKG-6: ask for a date with no open slots.
		label: "Expedite request",
		href: "/book/expedite",
		icon: FlashIcon,
		requiredPermission: "bookings.expedite:request",
	},
	{
		label: "My transactions",
		href: "/transactions",
		icon: Invoice01Icon,
		wide: true,
		requiredPermission: "bookings.own:read",
	},
	{
		label: "My documents",
		href: "/documents",
		icon: Certificate01Icon,
		requiredPermission: "certificates.own:read",
	},
	{
		label: "Processing",
		href: "/processing",
		icon: Task01Icon,
		wide: true,
		requiredPermission: "processing.queue:read",
	},
	{
		// PRC-2: encode a walk-in client and book them into today's schedule.
		label: "Walk-in",
		href: "/processing/walk-in",
		icon: UserAdd01Icon,
		requiredPermission: "bookings.walk-in:create",
	},
	{
		// BKG-6: approve or reject expedite requests. Module Admins hold this key.
		label: "Expedite requests",
		href: "/expedite-requests",
		icon: Timer01Icon,
		wide: true,
		requiredPermission: "bookings.expedite:approve",
	},
	{
		// BKG-7: book a designated person regardless of capacity.
		label: "VIP booking",
		href: "/vip-bookings",
		icon: StarIcon,
		requiredPermission: "bookings.vip:create",
	},
	{
		// BKG-8: find a booking to reschedule a service or apply an override.
		label: "Manage bookings",
		href: "/manage-bookings",
		icon: Search01Icon,
		wide: true,
		requiredPermission: "bookings.all:read",
	},
	{
		// PRC-3: head approval and overrides. Processing Officers do not hold this key.
		label: "Approvals",
		href: "/processing/approvals",
		icon: SecurityCheckIcon,
		requiredPermission: "processing.assessments:approve",
	},
	{
		label: "Offline sync",
		href: "/processing/sync",
		icon: CloudSavingDone01Icon,
		requiredPermission: "processing.offline:use",
	},
	{
		// CRT-6: the day's seminar sessions: mark attendance and issue Food Safety Training Certificates.
		label: "Seminars",
		href: "/seminars",
		icon: TeacherIcon,
		requiredPermission: "certificates.documents:issue",
	},
	{
		// PAY-4: record onsite payments. Cashier and Collecting Officer.
		label: "Cashier",
		href: "/cashier",
		icon: Money03Icon,
		requiredPermission: "payments.onsite:collect",
	},
	{
		// PAY-6: late and duplicate payments staff must resolve.
		label: "Payment exceptions",
		href: "/payment-exceptions",
		icon: Alert02Icon,
		wide: true,
		requiredPermission: "payments.transactions:read",
	},
	{
		// PAY-7: file, approve and settle refunds and forfeitures.
		label: "Refunds",
		href: "/refunds",
		icon: MoneyReceiveCircleIcon,
		wide: true,
		requiredPermission: ["payments.refunds:request", "payments.refunds:approve"],
	},
	{
		// PAY-10: the collecting officer closes the day and records deposits.
		label: "My collections",
		href: "/my-collections",
		icon: Wallet01Icon,
		requiredPermission: "payments.onsite:collect",
	},
	{
		// PAY-10: supervisors see every officer's days and verify deposits.
		label: "Collection reports",
		href: "/collection-reports",
		icon: ChartBarLineIcon,
		wide: true,
		requiredPermission: "payments.deposits:verify",
	},
	{
		label: "User Management",
		href: "/user-management",
		icon: UserSettings01Icon,
		wide: true,
		section: "Administration",
		requiredPermission: ["users.accounts:read", "users.accounts:manage"],
	},
	{
		label: "Locations",
		href: "/locations",
		icon: Location01Icon,
		wide: true,
		section: "Administration",
		requiredPermission: "settings.locations:manage",
	},
	{
		label: "Services",
		href: "/services",
		icon: ServiceIcon,
		wide: true,
		section: "Administration",
		requiredPermission: "settings.services:manage",
	},
	{
		label: "Forms",
		href: "/forms",
		icon: FileEditIcon,
		section: "Administration",
		requiredPermission: "forms.templates:manage",
	},
	{
		label: "Schedules",
		href: "/schedules",
		icon: Calendar01Icon,
		wide: true,
		section: "Administration",
		requiredPermission: "schedules.slots:manage",
	},
	{
		label: "Payment Channels",
		href: "/payment-channels",
		icon: CreditCardIcon,
		section: "Administration",
		requiredPermission: "settings.payment-channels:manage",
	},
	{
		// PAY-9: register and revoke self-service payment kiosks.
		label: "Kiosks",
		href: "/kiosks",
		icon: ComputerIcon,
		section: "Administration",
		requiredPermission: "settings.payment-channels:manage",
	},
	{
		label: "Announcements",
		href: "/announcements",
		icon: Megaphone01Icon,
		section: "Administration",
		requiredPermission: "settings.announcements:manage",
	},
	{
		label: "Policies",
		href: "/policies",
		icon: LegalDocument01Icon,
		section: "Administration",
		requiredPermission: "settings.policies:manage",
	},
	{
		// ADM-10: major configuration changes held for Super Admin approval.
		label: "Change approvals",
		href: "/change-approvals",
		icon: GitPullRequestIcon,
		wide: true,
		section: "Administration",
		requiredPermission: "settings.changes:approve",
	},
	{
		label: "Staff activity",
		href: "/staff-activity",
		icon: Activity01Icon,
		wide: true,
		section: "Administration",
		requiredPermission: "reports.operations:read",
	},
	{
		label: "Transaction monitor",
		href: "/transaction-monitor",
		icon: Analytics01Icon,
		wide: true,
		section: "Administration",
		requiredPermission: "reports.transactions:read",
	},
	{
		label: "Sales and collections",
		href: "/sales-reports",
		icon: ChartLineData01Icon,
		wide: true,
		section: "Administration",
		requiredPermission: "reports.sales:read",
	},
	{
		label: "Custom reports",
		href: "/custom-reports",
		icon: FileSearchIcon,
		wide: true,
		section: "Administration",
		requiredPermission: "reports.operations:read",
	},
	{
		label: "Operations reports",
		href: "/operations-reports",
		icon: ListViewIcon,
		wide: true,
		section: "Administration",
		requiredPermission: "reports.operations:read",
	},
	{
		label: "Audit log",
		href: "/audit-log",
		icon: ShieldKeyIcon,
		wide: true,
		section: "Administration",
		requiredPermission: "audit.logs:read",
	},
	{
		// MIG-1: legacy import batches.
		label: "Data import",
		href: "/data-import",
		icon: FileImportIcon,
		wide: true,
		section: "Administration",
		requiredPermission: "migration.imports:manage",
	},
	{
		// MIG-6: turnover exports.
		label: "Turnover export",
		href: "/turnover",
		icon: FileExportIcon,
		section: "Administration",
		requiredPermission: "migration.exports:create",
	},
]

export const dashboardRouteTitles: readonly Pick<DashboardNavItem, "href" | "label">[] = [
	...navItems.map(({ href, label }) => ({ href, label })),
	{
		label: "Account",
		href: "/account",
	},
]

/**
 * The link that matches the current page, if any. The most specific match
 * wins, so /processing/approvals is Approvals while /processing/44 stays
 * Processing (PRC-3). `knownHrefs` lists every route the app has, not only
 * the role's: when the best match is a route the role has no link to, nothing
 * is active, so /processing/walk-in does not light up Processing (UI-3, D12).
 */
export function getActiveNavHref(
	pathname: string,
	hrefs: readonly string[],
	knownHrefs: readonly string[] = hrefs
): string | undefined {
	const best = [...new Set([...hrefs, ...knownHrefs])]
		.filter(href => pathname === href || pathname.startsWith(`${href}/`))
		.sort((a, b) => b.length - a.length)[0]

	return best !== undefined && hrefs.includes(best) ? best : undefined
}

/** Every route the dashboard knows, for `getActiveNavHref`'s `knownHrefs`. */
export const knownDashboardHrefs: readonly string[] = dashboardRouteTitles.map(route => route.href)

/** UI-3: table and report pages get the wider container, see `wide` on the nav items. */
export function isWideRoute(pathname: string): boolean {
	const href = getActiveNavHref(pathname, knownDashboardHrefs)

	return navItems.some(item => item.href === href && item.wide === true)
}

/** UI-3 (A6): a client has no "Workspace", only their own account. */
export function getBreadcrumbRoot(isClient: boolean): string {
	return isClient ? "My account" : "Workspace"
}

/**
 * UI-3 (D8): Administration opens by default when the page is in it, or when
 * most of the role's links are in it. A saved choice overrides this.
 */
export function isAdminGroupDefaultOpen(
	items: readonly DashboardNavItem[],
	activeHref: string | undefined
): boolean {
	const adminCount = items.filter(item => item.section === "Administration").length

	return (
		adminCount > 0 &&
		(adminCount * 2 > items.length ||
			items.some(item => item.section === "Administration" && item.href === activeHref))
	)
}

export function getDashboardRouteTitle(pathname: string): string {
	const activeHref = getActiveNavHref(
		pathname,
		dashboardRouteTitles.map(route => route.href)
	)
	const currentRoute = dashboardRouteTitles.find(route => route.href === activeHref)

	return currentRoute?.label ?? "Dashboard"
}

export function getAccessibleNavItems(access: AccessProfile): DashboardNavItem[] {
	return navItems.filter(item =>
		canAccess(access, {
			requiredPermission: item.requiredPermission,
			requiredRole: item.requiredRole,
		})
	)
}
