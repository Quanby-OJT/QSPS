import { describe, expect, it } from "vitest"

import { NON_PERSISTED_QUERY_ROOTS, shouldDehydrateQuery, shouldPersistQuery } from "./query-client"

interface QueryState {
	status: string
	fetchStatus: string
	data: unknown
}

const success: QueryState = { status: "success", fetchStatus: "idle", data: {} }
const pending: QueryState = { status: "pending", fetchStatus: "fetching", data: undefined }

const query = (queryKey: readonly unknown[], state: QueryState = success) => ({ queryKey, state })

const orpcKey = (...path: string[]) => [["orpc", ...path], { type: "query" }]

describe("shouldPersistQuery", () => {
	it.each([
		["the session identity", ["session"]],
		["the rbac user directory", ["rbac", "users"]],
		["rbac roles", ["rbac", "roles"]],
		["rbac permissions", ["rbac", "permissions"]],
		["walk-in client directory lookups", ["walk-in", "clients", "09171234567"]],
	])("never persists %s", (_label, key) => {
		expect(shouldPersistQuery(query(key))).toBe(false)
	})

	it("persists non-personal walk-in reference data (slots, active form templates, policies)", () => {
		expect(shouldPersistQuery(query(["walk-in", "slots", 1]))).toBe(true)
		expect(shouldPersistQuery(query(["walk-in", "form", 1]))).toBe(true)
		expect(shouldPersistQuery(query(["walk-in", "policies", 1]))).toBe(true)
	})

	it("persists only the minimal cashier queue and session data needed for offline collection", () => {
		expect(shouldPersistQuery(query(["cashier-offline", "today-queue"]))).toBe(true)
		expect(shouldPersistQuery(query(["cashier-offline", "session", "current"]))).toBe(true)
		expect(shouldPersistQuery(query(["cashier-offline", "client-search"]))).toBe(false)
	})

	it("never saves a payment's status to browser storage", () => {
		expect(shouldPersistQuery(query(["payments", 1]))).toBe(false)
	})

	it("excludes a sensitive root even when it appears inside an oRPC path segment", () => {
		expect(shouldPersistQuery(query(orpcKey("rbac", "users", "list")))).toBe(false)
	})

	it("excludes sensitive queries in every state, not just settled ones", () => {
		expect(shouldPersistQuery(query(["session"], pending))).toBe(false)
		expect(shouldPersistQuery(query(["rbac", "users"], pending))).toBe(false)
	})

	it("still persists offline-first application data", () => {
		expect(shouldPersistQuery(query(orpcKey("example", "todo", "list")))).toBe(true)
		expect(shouldPersistQuery(query(["todos"]))).toBe(true)
		expect(shouldPersistQuery(query(["processing", "queue", "2026-12-01"]))).toBe(true)
	})

	it("keeps persisting pending queries so offline reads survive a reload", () => {
		expect(shouldPersistQuery(query(orpcKey("example", "todo", "list"), pending))).toBe(true)
	})

	it("tolerates an empty or non-string key without persisting by accident", () => {
		expect(shouldPersistQuery(query([]))).toBe(true)
		expect(shouldPersistQuery(query([{ scope: "session" }]))).toBe(true)
	})

	it("lists the sensitive roots", () => {
		expect([...NON_PERSISTED_QUERY_ROOTS]).toEqual([
			"session",
			"rbac",
			"payments",
			"certificates",
			"walk-in",
			"sales-report",
			"dashboard-reports",
			"expedite",
			"custom-reports",
			"vip",
			"staff-bookings",
		])
	})
})

describe("shouldDehydrateQuery", () => {
	it("still dehydrates session data for SSR hydration", () => {
		expect(shouldDehydrateQuery(query(["session"]))).toBe(true)
	})
})
