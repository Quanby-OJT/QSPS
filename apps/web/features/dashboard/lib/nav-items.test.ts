import { describe, expect, it } from "vitest"

import {
	getActiveNavHref,
	getBreadcrumbRoot,
	isAdminGroupDefaultOpen,
	isWideRoute,
	knownDashboardHrefs,
	navItems,
} from "./nav-items"

const byHref = (...hrefs: string[]) => navItems.filter(item => hrefs.includes(item.href))

describe("getActiveNavHref", () => {
	const roleHrefs = ["/dashboard", "/processing"]

	it("picks the most specific link the role has", () => {
		expect(getActiveNavHref("/processing/44", roleHrefs, knownDashboardHrefs)).toBe("/processing")
	})

	it("highlights nothing when the page is not in the role's sidebar (D12)", () => {
		// /processing/walk-in is a known page the role has no link to: its
		// parent, Processing, must not light up.
		expect(getActiveNavHref("/processing/walk-in", roleHrefs, knownDashboardHrefs)).toBeUndefined()
		expect(getActiveNavHref("/account", roleHrefs, knownDashboardHrefs)).toBeUndefined()
	})

	it("keeps matching on its own when no known list is given", () => {
		expect(
			getActiveNavHref("/processing/approvals", ["/processing", "/processing/approvals"])
		).toBe("/processing/approvals")
	})
})

describe("isAdminGroupDefaultOpen", () => {
	it("opens when most of the role's links are in Administration", () => {
		const items = byHref("/dashboard", "/audit-log", "/locations")
		expect(isAdminGroupDefaultOpen(items, "/dashboard")).toBe(true)
	})

	it("stays closed when only a minority is, and the page is elsewhere", () => {
		const items = byHref("/dashboard", "/processing", "/cashier", "/audit-log")
		expect(isAdminGroupDefaultOpen(items, "/processing")).toBe(false)
	})

	it("opens when the current page is an Administration link", () => {
		const items = byHref("/dashboard", "/processing", "/cashier", "/audit-log")
		expect(isAdminGroupDefaultOpen(items, "/audit-log")).toBe(true)
	})

	it("is closed for a role with no Administration links", () => {
		expect(isAdminGroupDefaultOpen(byHref("/dashboard", "/book"), "/dashboard")).toBe(false)
	})
})

describe("getBreadcrumbRoot", () => {
	it("says My account for a client and Workspace for staff (A6)", () => {
		expect(getBreadcrumbRoot(true)).toBe("My account")
		expect(getBreadcrumbRoot(false)).toBe("Workspace")
	})
})

describe("nav items", () => {
	it("gives every sidebar link its own icon (A5)", () => {
		expect(new Set(navItems.map(item => item.icon)).size).toBe(navItems.length)
	})

	it("uses the wide container for the audit-log, locations and user-management pages", () => {
		expect(isWideRoute("/audit-log")).toBe(true)
		expect(isWideRoute("/locations")).toBe(true)
		expect(isWideRoute("/user-management")).toBe(true)
		expect(isWideRoute("/book")).toBe(false)
		expect(isWideRoute("/processing/walk-in")).toBe(false)
	})
})
