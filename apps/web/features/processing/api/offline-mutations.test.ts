import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { writeCacheIdentity } from "@/services/tanstack-query/cache-persistence"
import { IDENTITY_FIELD } from "@/services/tanstack-query/paused-mutation-identity"

import {
	createOfflineOperationMeta,
	dependenciesForAssessment,
	listPendingOfflineOperations,
	offlineMutationKeys,
	registerOfflineMutationDefaults,
	stampOfflineVariables,
	type OfflineAssessmentVariables,
	type OfflineWalkInVariables,
} from "./offline-mutations"

beforeEach(() => {
	window.localStorage.clear()
})

function enqueuePausedMutation(
	client: QueryClient,
	mutationKey: readonly unknown[],
	variables: object
) {
	const cache = client.getMutationCache()
	const mutation = cache.build(client, { mutationKey })
	mutation.state = {
		...mutation.state,
		isPaused: true,
		status: "pending",
		variables,
	} as typeof mutation.state
	return mutation
}

describe("offline-mutations", () => {
	it("registers persisted mutation defaults under stable keys", () => {
		const client = new QueryClient()
		registerOfflineMutationDefaults(client)

		expect(client.getMutationDefaults(offlineMutationKeys.walkInCreate)?.mutationFn).toBeTypeOf(
			"function"
		)
		expect(client.getMutationDefaults(offlineMutationKeys.assessmentRecord)?.mutationFn).toBeTypeOf(
			"function"
		)
	})

	it("stamps identity, client-generated UUID operation ID, and timestamp onto variables", () => {
		writeCacheIdentity("officer-1")
		const op = createOfflineOperationMeta("Juan Dela Cruz · Yellow Fever")
		const vars = stampOfflineVariables({
			op,
			bookingItemId: 42,
			referenceNumber: "QSPS-261201-ABC123",
			clientName: "Juan Dela Cruz",
			serviceName: "Yellow Fever",
			outcome: "cleared",
			notes: "",
			corrections: {},
		} satisfies OfflineAssessmentVariables)

		expect(vars.op.clientOpId).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
		)
		expect(new Date(vars.op.createdAt).toString()).not.toBe("Invalid Date")
		expect(vars[IDENTITY_FIELD]).toBeTruthy()
		expect(vars[IDENTITY_FIELD]).not.toBe("officer-1")
	})

	it("lists only the current signed-in user's queued offline entries in chronological order", () => {
		const client = new QueryClient()

		writeCacheIdentity("officer-1")
		const firstVars = stampOfflineVariables({
			op: {
				clientOpId: "11111111-1111-1111-1111-111111111111",
				createdAt: "2026-12-01T01:00:00.000Z",
				summary: "Walk-in: Maria Santos",
			},
			existingClientId: null,
			newClient: null,
			booking: {
				serviceName: "Yellow Fever",
				scheduleSlotId: 10,
				slotLabel: "08:00–09:00",
				acceptedPolicyDocumentIds: [],
			},
		} satisfies OfflineWalkInVariables)
		enqueuePausedMutation(client, offlineMutationKeys.walkInCreate, firstVars)

		// Another officer's queued item on the same device
		writeCacheIdentity("officer-2")
		const foreignVars = stampOfflineVariables({
			op: {
				clientOpId: "22222222-2222-2222-2222-222222222222",
				createdAt: "2026-12-01T01:05:00.000Z",
				summary: "Assessment: Foreign User",
			},
			bookingItemId: 99,
			referenceNumber: "QSPS-261201-XYZ999",
			clientName: "Foreign User",
			serviceName: "Physical Exam",
			outcome: "cleared",
			notes: "",
			corrections: {},
		} satisfies OfflineAssessmentVariables)
		enqueuePausedMutation(client, offlineMutationKeys.assessmentRecord, foreignVars)

		// Switch back to officer-1
		writeCacheIdentity("officer-1")
		const pending = listPendingOfflineOperations(client)

		expect(pending).toHaveLength(1)
		expect(pending[0]).toMatchObject({
			kind: "walk-in",
			clientOpId: "11111111-1111-1111-1111-111111111111",
			summary: "Walk-in: Maria Santos",
			status: "pending",
		})
	})

	it("makes a later assessment depend on an earlier pending assessment for the same item", () => {
		const client = new QueryClient()
		writeCacheIdentity("officer-1")
		const earlier = stampOfflineVariables({
			op: {
				clientOpId: "33333333-3333-4333-8333-333333333333",
				createdAt: "2026-12-01T01:00:00.000Z",
				summary: "Assessment",
			},
			bookingItemId: 44,
		})
		enqueuePausedMutation(client, offlineMutationKeys.assessmentRecord, earlier)
		expect(dependenciesForAssessment(client, 44)).toEqual([earlier.op.clientOpId])
		expect(dependenciesForAssessment(client, 45)).toEqual([])
	})
})

describe("offline assessment replay", () => {
	afterEach(() => {
		vi.unstubAllGlobals()
	})

	async function replay() {
		writeCacheIdentity("officer-1")
		const calls: string[] = []
		const bodies: unknown[] = []
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: string, init?: RequestInit) => {
				calls.push(`${init?.method ?? "GET"} ${url.slice(url.indexOf("/processing"))}`)
				if (init?.body) bodies.push(JSON.parse(String(init.body)))
				const body = {
					status: "applied",
					conflictReason: null,
					result: {
						bookingItemId: 44,
						status: "returned",
						startsAt: "2026-12-01T01:00:00.000Z",
						endsAt: "2026-12-01T02:00:00.000Z",
						assessments: [],
						steps: [],
					},
				}
				return new Response(JSON.stringify(body), {
					status: 200,
					headers: { "Content-Type": "application/json" },
				})
			})
		)
		const client = new QueryClient()
		registerOfflineMutationDefaults(client)
		const variables = stampOfflineVariables({
			op: createOfflineOperationMeta("Assessment: Juan Dela Cruz"),
			bookingItemId: 44,
			referenceNumber: "QSPS-261201-ABC123",
			clientName: "Juan Dela Cruz",
			serviceName: "Yellow Fever",
			outcome: "returned",
			notes: "Fix the passport number",
			corrections: {},
		} satisfies OfflineAssessmentVariables)
		await client
			.getMutationCache()
			.build(client, { mutationKey: offlineMutationKeys.assessmentRecord })
			.execute(variables)
		return { calls, bodies }
	}

	it("submits the operation envelope, including its dependency list", async () => {
		const { calls, bodies } = await replay()
		expect(calls).toEqual(["POST /processing/sync"])
		expect(bodies[0]).toMatchObject({
			kind: "assessment",
			dependsOn: [],
			payload: { bookingItemId: 44, outcome: "returned" },
		})
		expect(bodies[0]).toHaveProperty("clientOpId")
		expect(bodies[0]).toHaveProperty("capturedAt")
	})
})
