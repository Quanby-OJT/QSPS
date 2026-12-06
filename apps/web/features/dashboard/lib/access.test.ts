import { describe, expect, it } from "vitest"

import type { PermissionName } from "@repo/contracts"

import { canAccess, permissionAvailability, type AccessProfile } from "./access"
import {
	getAccessibleNavItems,
	getActiveNavHref,
	getDashboardRouteTitle,
	navItems,
} from "./nav-items"

const noAccess: AccessProfile = {
	roles: [],
	permissions: [],
}

describe("canAccess", () => {
	it("allows base items without requirements", () => {
		expect(canAccess(noAccess, {})).toBe(true)
	})

	it("allows the Super Admin role to satisfy permission requirements", () => {
		expect(
			canAccess(
				{ roles: ["Super Admin"], permissions: [] },
				{ requiredPermission: "users.roles:manage" }
			)
		).toBe(true)
	})

	it("allows exact permission matches", () => {
		expect(
			canAccess(
				{ roles: [], permissions: ["bookings.own:read"] },
				{ requiredPermission: "bookings.own:read" }
			)
		).toBe(true)
	})

	it("allows resource wildcard permission matches", () => {
		// The API now expands wildcards before sending them, but the helper still
		// honours one if it ever arrives.
		expect(
			canAccess(
				{ roles: [], permissions: ["bookings.own:*" as PermissionName] },
				{ requiredPermission: "bookings.own:cancel" }
			)
		).toBe(true)
	})

	it("allows any listed permission to match", () => {
		expect(
			canAccess(
				{ roles: [], permissions: ["users.accounts:manage"] },
				{ requiredPermission: ["users.accounts:read", "users.accounts:manage"] }
			)
		).toBe(true)
	})

	it("allows role requirements to match", () => {
		expect(canAccess({ roles: ["Cashier"], permissions: [] }, { requiredRole: "Cashier" })).toBe(
			true
		)
	})

	it("denies restricted items when no requirement matches", () => {
		expect(canAccess(noAccess, { requiredPermission: "users.accounts:read" })).toBe(false)
		expect(canAccess({ roles: ["Client"], permissions: [] }, { requiredRole: "Cashier" })).toBe(
			false
		)
	})
})

describe("permissionAvailability", () => {
	it("treats a failed lookup as unavailable, not as a missing permission", () => {
		expect(
			permissionAvailability(
				{ status: "error", roles: [], permissions: [] },
				{ requiredPermission: "bookings.own:create" }
			)
		).toBe("unavailable")
	})

	it("denies a loaded profile that does not hold the permission", () => {
		expect(
			permissionAvailability(
				{ status: "loaded", roles: [], permissions: [] },
				{ requiredPermission: "bookings.own:create" }
			)
		).toBe("denied")
	})

	it("allows a loaded profile that holds the permission", () => {
		expect(
			permissionAvailability(
				{ status: "loaded", roles: [], permissions: ["bookings.own:create"] },
				{ requiredPermission: "bookings.own:create" }
			)
		).toBe("allowed")
	})
})

describe("navItems", () => {
	it("defines base and RBAC-gated dashboard destinations", () => {
		expect(navItems).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ label: "Dashboard", href: "/dashboard" }),
				expect.objectContaining({
					label: "Book an appointment",
					href: "/book",
					requiredPermission: "bookings.own:create",
				}),
				expect.objectContaining({
					label: "Processing",
					href: "/processing",
					requiredPermission: "processing.queue:read",
				}),
				expect.objectContaining({
					label: "Expedite request",
					href: "/book/expedite",
					requiredPermission: "bookings.expedite:request",
				}),
				expect.objectContaining({
					label: "Expedite requests",
					href: "/expedite-requests",
					requiredPermission: "bookings.expedite:approve",
				}),
				expect.objectContaining({
					label: "VIP booking",
					href: "/vip-bookings",
					requiredPermission: "bookings.vip:create",
				}),
				expect.objectContaining({
					label: "Manage bookings",
					href: "/manage-bookings",
					requiredPermission: "bookings.all:read",
				}),
				expect.objectContaining({
					label: "Walk-in",
					href: "/processing/walk-in",
					requiredPermission: "bookings.walk-in:create",
				}),
				expect.objectContaining({
					label: "Approvals",
					href: "/processing/approvals",
					requiredPermission: "processing.assessments:approve",
				}),
				expect.objectContaining({
					label: "Cashier",
					href: "/cashier",
					requiredPermission: "payments.onsite:collect",
				}),
				expect.objectContaining({
					label: "Payment exceptions",
					href: "/payment-exceptions",
					requiredPermission: "payments.transactions:read",
				}),
				expect.objectContaining({
					label: "Refunds",
					href: "/refunds",
					requiredPermission: ["payments.refunds:request", "payments.refunds:approve"],
				}),
				expect.objectContaining({
					label: "My collections",
					href: "/my-collections",
					requiredPermission: "payments.onsite:collect",
				}),
				expect.objectContaining({
					label: "Collection reports",
					href: "/collection-reports",
					requiredPermission: "payments.deposits:verify",
				}),
				expect.objectContaining({
					label: "User Management",
					href: "/user-management",
					section: "Administration",
					requiredPermission: ["users.accounts:read", "users.accounts:manage"],
				}),
				expect.objectContaining({
					label: "Locations",
					href: "/locations",
					section: "Administration",
					requiredPermission: "settings.locations:manage",
				}),
				expect.objectContaining({
					label: "Services",
					href: "/services",
					section: "Administration",
					requiredPermission: "settings.services:manage",
				}),
				expect.objectContaining({
					label: "Forms",
					href: "/forms",
					section: "Administration",
					requiredPermission: "forms.templates:manage",
				}),
				expect.objectContaining({
					label: "Schedules",
					href: "/schedules",
					section: "Administration",
					requiredPermission: "schedules.slots:manage",
				}),
				expect.objectContaining({
					label: "Payment Channels",
					href: "/payment-channels",
					section: "Administration",
					requiredPermission: "settings.payment-channels:manage",
				}),
				expect.objectContaining({
					label: "Kiosks",
					href: "/kiosks",
					section: "Administration",
					requiredPermission: "settings.kiosks:manage",
				}),
				expect.objectContaining({
					label: "Policies",
					href: "/policies",
					section: "Administration",
					requiredPermission: "settings.policies:manage",
				}),
				expect.objectContaining({
					label: "Audit log",
					href: "/audit-log",
					section: "Administration",
					requiredPermission: "audit.logs:read",
				}),
			])
		)
	})

	it("ADM-10: shows Change approvals only with settings.changes:approve", () => {
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["settings.changes:approve"] }).map(
				item => item.label
			)
		).toContain("Change approvals")
		// A System Admin holds every other settings key, but not this one.
		expect(
			getAccessibleNavItems({
				roles: ["System Admin"],
				permissions: [
					"settings.policies:manage",
					"settings.services:manage",
					"settings.payment-channels:manage",
					"users.roles:manage",
				],
			}).map(item => item.label)
		).not.toContain("Change approvals")
	})

	it("filters visible items from the shared access helper", () => {
		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["reports.operations:read"],
			}).map(item => item.label)
		).toEqual(["Dashboard", "Staff activity", "Custom reports", "Operations reports"])
		expect(getAccessibleNavItems(noAccess).map(item => item.label)).toEqual(["Dashboard"])

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["users.accounts:read"] }).map(
				item => item.label
			)
		).toContain("User Management")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["settings.locations:manage"] }).map(
				item => item.label
			)
		).toContain("Locations")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["settings.services:manage"] }).map(
				item => item.label
			)
		).toContain("Services")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["bookings.own:read"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "My transactions"])

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["processing.queue:read"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Processing"])

		// PRC-2: the Processing Officer encodes walk-ins.
		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["processing.queue:read", "bookings.walk-in:create"],
			}).map(item => item.label)
		).toEqual(["Dashboard", "Processing", "Walk-in"])

		// BKG-6: clients request expedite bookings; Module Admins approve them.
		expect(
			getAccessibleNavItems({
				roles: ["Client"],
				permissions: ["bookings.own:create", "bookings.expedite:request"],
			}).map(item => item.label)
		).toEqual(["Dashboard", "Book an appointment", "Expedite request"])
		// RON-297: the request form is for client accounts only, whatever the permissions.
		expect(
			getAccessibleNavItems({
				roles: ["Module Admin"],
				permissions: [
					"bookings.own:create",
					"bookings.expedite:request",
					"bookings.expedite:approve",
				],
			}).map(item => item.label)
		).toEqual(["Dashboard", "Book an appointment", "Expedite requests"])
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["bookings.expedite:approve"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Expedite requests"])

		// BKG-7: VIP booking needs bookings.vip:create (Module Admin).
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["bookings.vip:create"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "VIP booking"])

		// BKG-8: Manage bookings needs bookings.all:read (Module and System Admin).
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["bookings.all:read"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Manage bookings"])

		// PRC-3: Approvals needs processing.assessments:approve (Module Admin), not the officer keys.
		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["processing.queue:read", "processing.assessments:approve"],
			}).map(item => item.label)
		).toEqual(["Dashboard", "Processing", "Approvals"])

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["bookings.own:create"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Book an appointment"])

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["schedules.slots:manage"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Schedules"])

		// ADM-6: the Policies link needs settings.policies:manage.
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["settings.policies:manage"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Policies"])

		// FRM-1: the Forms link needs forms.templates:manage.
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["forms.templates:manage"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Forms"])

		// CRT-6: Seminars needs certificates.documents:issue, the same key as issuing a document.
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["certificates.documents:issue"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Seminars"])

		// PAY-4: the Cashier role sees the Cashier link and nothing that edits clients or schedules.
		// PAY-7: payments.refunds:request adds Refunds.
		expect(
			getAccessibleNavItems({
				roles: ["Cashier"],
				permissions: [
					"payments.onsite:collect",
					"payments.transactions:read",
					"payments.refunds:request",
					"bookings.all:read",
					"reports.dashboard:read",
				],
			}).map(item => item.label)
		).toEqual([
			"Dashboard",
			"Manage bookings",
			"Cashier",
			"Payment exceptions",
			"Refunds",
			"My collections",
		])

		// ADM-3: the Audit log link needs audit.logs:read.
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["audit.logs:read"] }).map(item => item.label)
		).toEqual(["Dashboard", "Audit log"])

		expect(
			getAccessibleNavItems({ roles: ["Super Admin"], permissions: [] }).map(item => item.label)
		).toEqual([
			"Dashboard",
			"Book an appointment",
			"My transactions",
			"My documents",
			"Processing",
			"Walk-in",
			"Expedite requests",
			"VIP booking",
			"Manage bookings",
			"Approvals",
			"Offline sync",
			"Seminars",
			"Cashier",
			"Payment exceptions",
			"Refunds",
			"My collections",
			"Collection reports",
			"Settlement reconciliation",
			"User Management",
			"Locations",
			"Services",
			"Forms",
			"Schedules",
			"Payment Channels",
			"Kiosks",
			"Announcements",
			"Policies",
			"Change approvals",
			"Staff activity",
			"Transaction monitor",
			"Sales and collections",
			"Custom reports",
			"Operations reports",
			"Audit log",
			"Data import",
			"Turnover export",
		])

		// RON-256: payment channels and kiosks are separate keys now.
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["settings.payment-channels:manage"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Payment Channels"])
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["settings.kiosks:manage"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Kiosks"])

		// RON-287: Auditors (read) and payment administrators (import, resolve) see reconciliation.
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["payments.reconciliation:read"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Settlement reconciliation"])

		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["reports.operations:read"],
			}).map(item => item.label)
		).toEqual(["Dashboard", "Staff activity", "Custom reports", "Operations reports"])
	})

	it("resolves mobile header titles from dashboard routes", () => {
		expect(getDashboardRouteTitle("/dashboard")).toBe("Dashboard")
		expect(getDashboardRouteTitle("/user-management")).toBe("User Management")
		expect(getDashboardRouteTitle("/locations")).toBe("Locations")
		expect(getDashboardRouteTitle("/services")).toBe("Services")
		expect(getDashboardRouteTitle("/schedules")).toBe("Schedules")
		expect(getDashboardRouteTitle("/payment-channels")).toBe("Payment Channels")
		expect(getDashboardRouteTitle("/kiosks")).toBe("Kiosks")
		expect(getDashboardRouteTitle("/staff-activity")).toBe("Staff activity")
		expect(getDashboardRouteTitle("/transaction-monitor")).toBe("Transaction monitor")
		expect(
			getAccessibleNavItems({ roles: [], permissions: ["reports.sales:read"] }).map(
				item => item.label
			)
		).toEqual(["Dashboard", "Sales and collections"])
		expect(getDashboardRouteTitle("/sales-reports")).toBe("Sales and collections")
		expect(getDashboardRouteTitle("/custom-reports")).toBe("Custom reports")
		expect(getDashboardRouteTitle("/operations-reports")).toBe("Operations reports")
		expect(getDashboardRouteTitle("/audit-log")).toBe("Audit log")
		expect(getDashboardRouteTitle("/data-import/3")).toBe("Data import")
		expect(getDashboardRouteTitle("/turnover")).toBe("Turnover export")
		expect(getDashboardRouteTitle("/policies")).toBe("Policies")
		expect(getDashboardRouteTitle("/forms/7")).toBe("Forms")
		expect(getDashboardRouteTitle("/book")).toBe("Book an appointment")
		expect(getDashboardRouteTitle("/transactions")).toBe("My transactions")
		expect(getDashboardRouteTitle("/transactions/42")).toBe("My transactions")
		expect(getDashboardRouteTitle("/processing/44")).toBe("Processing")
		expect(getDashboardRouteTitle("/processing/approvals")).toBe("Approvals")
		expect(getDashboardRouteTitle("/processing/walk-in")).toBe("Walk-in")
		expect(getDashboardRouteTitle("/book/expedite")).toBe("Expedite request")
		expect(getDashboardRouteTitle("/expedite-requests")).toBe("Expedite requests")
		expect(getDashboardRouteTitle("/vip-bookings")).toBe("VIP booking")
		expect(getDashboardRouteTitle("/manage-bookings")).toBe("Manage bookings")
		expect(getDashboardRouteTitle("/account")).toBe("Account")
		expect(getDashboardRouteTitle("/cashier")).toBe("Cashier")
		expect(getDashboardRouteTitle("/payment-exceptions")).toBe("Payment exceptions")
		expect(getDashboardRouteTitle("/refunds")).toBe("Refunds")
		expect(getDashboardRouteTitle("/my-collections")).toBe("My collections")
		expect(getDashboardRouteTitle("/collection-reports")).toBe("Collection reports")
		expect(getDashboardRouteTitle("/settlement-reconciliation")).toBe("Settlement reconciliation")
		expect(getDashboardRouteTitle("/seminars")).toBe("Seminars")
	})

	it("marks only the most specific link active (PRC-3)", () => {
		const hrefs = ["/dashboard", "/processing", "/processing/approvals"]
		expect(getActiveNavHref("/processing/approvals", hrefs)).toBe("/processing/approvals")
		expect(getActiveNavHref("/processing/44", hrefs)).toBe("/processing")
		expect(getActiveNavHref("/processing", hrefs)).toBe("/processing")
		expect(getActiveNavHref("/book", hrefs)).toBeUndefined()
	})
})
