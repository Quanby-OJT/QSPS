import {
	AccountSetting01Icon,
	Add01Icon,
	Alert02Icon,
	CheckmarkCircle02Icon,
	Clock01Icon,
	DashboardSquare01Icon,
	File01Icon,
	Search01Icon,
	SecurityCheckIcon,
	ShieldKeyIcon,
	StarIcon,
	Ticket01Icon,
	UserGroupIcon,
	UserMultipleIcon,
} from "@hugeicons/core-free-icons"
import { type IconSvgElement } from "@hugeicons/react"

import { type PermissionName } from "@repo/contracts"

import { canAccess, isClientAccess, type AccessProfile, type RoleRequirement } from "./access"

type DashboardHref = `/${string}`

export interface DashboardNavItem {
	label: string
	href: DashboardHref
	icon: IconSvgElement
	section?: string
	requiredPermission?: PermissionName | readonly PermissionName[]
	requiredRole?: RoleRequirement
	/**
	 * RON-297: shown only to client accounts (the Client role), never to staff,
	 * even a Super Admin who holds every permission.
	 */
	clientOnly?: boolean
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
		icon: Add01Icon,
		requiredPermission: "bookings.own:create",
	},
	{
		// BKG-6: ask for a date with no open slots. RON-297: clients only; staff
		// manage requests on "Expedite requests".
		label: "Expedite request",
		href: "/book/expedite",
		icon: Clock01Icon,
		requiredPermission: "bookings.expedite:request",
		clientOnly: true,
	},
	{
		label: "My transactions",
		href: "/transactions",
		icon: File01Icon,
		requiredPermission: "bookings.own:read",
	},
	{
		label: "My documents",
		href: "/documents",
		icon: File01Icon,
		requiredPermission: "certificates.own:read",
	},
	{
		label: "Processing",
		href: "/processing",
		icon: CheckmarkCircle02Icon,
		requiredPermission: "processing.queue:read",
	},
	{
		// PRC-2: encode a walk-in client and book them into today's schedule.
		label: "Walk-in",
		href: "/processing/walk-in",
		icon: UserGroupIcon,
		requiredPermission: "bookings.walk-in:create",
	},
	{
		// BKG-6: approve or reject expedite requests. Module Admins hold this key.
		label: "Expedite requests",
		href: "/expedite-requests",
		icon: Clock01Icon,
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
		icon: Clock01Icon,
		requiredPermission: "processing.offline:use",
	},
	{
		// CRT-6: the day's seminar sessions: mark attendance and issue Food Safety Training Certificates.
		label: "Seminars",
		href: "/seminars",
		icon: UserMultipleIcon,
		requiredPermission: "certificates.documents:issue",
	},
	{
		// PAY-4: record onsite payments. Cashier and Collecting Officer.
		label: "Cashier",
		href: "/cashier",
		icon: Ticket01Icon,
		requiredPermission: "payments.onsite:collect",
	},
	{
		// PAY-6: late and duplicate payments staff must resolve.
		label: "Payment exceptions",
		href: "/payment-exceptions",
		icon: Alert02Icon,
		requiredPermission: "payments.transactions:read",
	},
	{
		// PAY-7: file, approve and settle refunds and forfeitures.
		label: "Refunds",
		href: "/refunds",
		icon: File01Icon,
		requiredPermission: ["payments.refunds:request", "payments.refunds:approve"],
	},
	{
		// PAY-10: the collecting officer closes the day and records deposits.
		label: "My collections",
		href: "/my-collections",
		icon: Ticket01Icon,
		requiredPermission: "payments.onsite:collect",
	},
	{
		// PAY-10: supervisors see every officer's days and verify deposits.
		label: "Collection reports",
		href: "/collection-reports",
		icon: CheckmarkCircle02Icon,
		requiredPermission: "payments.deposits:verify",
	},
	{
		// RON-287 (PAY-8): provider settlement files against QSPS payments. Auditors read only.
		label: "Settlement reconciliation",
		href: "/settlement-reconciliation",
		icon: CheckmarkCircle02Icon,
		requiredPermission: ["payments.reconciliation:read", "payments.deposits:verify"],
	},
	{
		label: "User Management",
		href: "/user-management",
		icon: UserMultipleIcon,
		section: "Administration",
		requiredPermission: ["users.accounts:read", "users.accounts:manage"],
	},
	{
		label: "Locations",
		href: "/locations",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "settings.locations:manage",
	},
	{
		label: "Services",
		href: "/services",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "settings.services:manage",
	},
	{
		label: "Forms",
		href: "/forms",
		icon: File01Icon,
		section: "Administration",
		requiredPermission: "forms.templates:manage",
	},
	{
		label: "Schedules",
		href: "/schedules",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "schedules.slots:manage",
	},
	{
		label: "Payment Channels",
		href: "/payment-channels",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "settings.payment-channels:manage",
	},
	{
		// PAY-9: register and revoke self-service payment kiosks (RON-256: own key).
		label: "Kiosks",
		href: "/kiosks",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "settings.kiosks:manage",
	},
	{
		label: "Announcements",
		href: "/announcements",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "settings.announcements:manage",
	},
	{
		label: "Policies",
		href: "/policies",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "settings.policies:manage",
	},
	{
		// ADM-10: major configuration changes held for Super Admin approval.
		label: "Change approvals",
		href: "/change-approvals",
		icon: AccountSetting01Icon,
		section: "Administration",
		requiredPermission: "settings.changes:approve",
	},
	{
		label: "Staff activity",
		href: "/staff-activity",
		icon: File01Icon,
		section: "Administration",
		requiredPermission: "reports.operations:read",
	},
	{
		label: "Transaction monitor",
		href: "/transaction-monitor",
		icon: File01Icon,
		section: "Administration",
		requiredPermission: "reports.transactions:read",
	},
	{
		label: "Sales and collections",
		href: "/sales-reports",
		icon: File01Icon,
		section: "Administration",
		requiredPermission: "reports.sales:read",
	},
	{
		label: "Custom reports",
		href: "/custom-reports",
		icon: File01Icon,
		section: "Administration",
		requiredPermission: "reports.operations:read",
	},
	{
		label: "Operations reports",
		href: "/operations-reports",
		icon: File01Icon,
		section: "Administration",
		requiredPermission: "reports.operations:read",
	},
	{
		label: "Audit log",
		href: "/audit-log",
		icon: ShieldKeyIcon,
		section: "Administration",
		requiredPermission: "audit.logs:read",
	},
	{
		// MIG-1: legacy import batches.
		label: "Data import",
		href: "/data-import",
		icon: File01Icon,
		section: "Administration",
		requiredPermission: "migration.imports:manage",
	},
	{
		// MIG-6: turnover exports.
		label: "Turnover export",
		href: "/turnover",
		icon: File01Icon,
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
 * Processing (PRC-3).
 */
export function getActiveNavHref(pathname: string, hrefs: readonly string[]): string | undefined {
	return hrefs
		.filter(href => pathname === href || pathname.startsWith(`${href}/`))
		.sort((a, b) => b.length - a.length)[0]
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
	return navItems.filter(
		item =>
			(!item.clientOnly || isClientAccess(access)) &&
			canAccess(access, {
				requiredPermission: item.requiredPermission,
				requiredRole: item.requiredRole,
			})
	)
}
