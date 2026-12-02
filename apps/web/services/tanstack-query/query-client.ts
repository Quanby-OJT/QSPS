import { cache } from "react"
import { StandardRPCJsonSerializer } from "@orpc/client/standard"
import { defaultShouldDehydrateQuery, isServer, QueryClient } from "@tanstack/react-query"

import { isFinalServerAnswer } from "@/services/tanstack-query/server-answer"
import { registerOfflineMutationDefaults } from "@/features/processing/api/offline-mutations"

const serializer = new StandardRPCJsonSerializer({ customJsonSerializers: [] })

export function serializeQueryData(data: unknown) {
	const [json, meta] = serializer.serialize(data)
	return { json, meta }
}

export function deserializeQueryData(data: { json: unknown; meta: unknown }) {
	return serializer.deserialize(
		data.json,
		data.meta as Parameters<typeof serializer.deserialize>[1]
	)
}

export function shouldDehydrateQuery(query: { state: { status: string } }) {
	return (
		defaultShouldDehydrateQuery(query as Parameters<typeof defaultShouldDehydrateQuery>[0]) ||
		query.state.status === "pending"
	)
}

interface DehydratableMutation {
	options?: { mutationKey?: readonly unknown[] }
	state: { isPaused: boolean; status?: string; error?: unknown }
}

/**
 * Paused mutations are always saved. Offline-queue mutations are also saved
 * while in flight, or after failing without a final server answer, so a
 * backend restart or a page refresh mid-sync does not lose the entry.
 */
export function shouldDehydrateMutation(mutation: DehydratableMutation) {
	if (mutation.state.isPaused) return true
	const key = mutation.options?.mutationKey
	if (!Array.isArray(key) || key[0] !== "offline") return false
	if (mutation.state.status === "pending") return true
	return mutation.state.status === "error" && !isFinalServerAnswer(mutation.state.error)
}

/**
 * Query-key roots that must never be written to IndexedDB.
 *
 * Note on `"walk-in"`: client lookups (`["walk-in", "clients", ...]`) carry
 * other people's personal data and stay excluded, whereas non-personal
 * location reference queries (`["walk-in", "slots" | "form" | "policies", ...]`)
 * are explicitly permitted below so offline walk-in encoding works (OFF-1).
 */
export const NON_PERSISTED_QUERY_ROOTS = [
	"session",
	"rbac",
	"payments",
	"certificates",
	"walk-in",
	"sales-report",
	"dashboard-reports",
	// BKG-6: expedite requests carry travel reasons and, for staff, other clients' details.
	"expedite",
	"custom-reports",
	// BKG-7: VIP client lookups carry other people's personal data.
	"vip",
	// BKG-8: staff booking lookups carry clients' details.
	"staff-bookings",
] as const

const PERSISTED_WALK_IN_SUBKEYS = new Set(["slots", "form", "policies"])
const PERSISTED_CASHIER_OFFLINE_SUBKEYS = new Set(["today-queue", "session"])

function queryKeyLabels(queryKey: readonly unknown[]): string[] {
	const [first] = queryKey

	if (typeof first === "string") return [first]
	if (Array.isArray(first)) return first.filter((part): part is string => typeof part === "string")
	return []
}

function isAllowedWalkInReferenceQuery(queryKey: readonly unknown[]): boolean {
	return (
		queryKey[0] === "walk-in" &&
		typeof queryKey[1] === "string" &&
		PERSISTED_WALK_IN_SUBKEYS.has(queryKey[1])
	)
}

function isAllowedCashierOfflineQuery(queryKey: readonly unknown[]): boolean {
	return (
		queryKey[0] === "cashier-offline" &&
		typeof queryKey[1] === "string" &&
		PERSISTED_CASHIER_OFFLINE_SUBKEYS.has(queryKey[1])
	)
}

/**
 * Whether a query may be written to the persisted (IndexedDB) cache.
 */
export function shouldPersistQuery(query: {
	queryKey: readonly unknown[]
	state: { status: string }
}) {
	if (isAllowedWalkInReferenceQuery(query.queryKey)) {
		return shouldDehydrateQuery(query)
	}
	if (query.queryKey[0] === "cashier-offline") {
		return isAllowedCashierOfflineQuery(query.queryKey) && shouldDehydrateQuery(query)
	}

	const denied = new Set<string>(NON_PERSISTED_QUERY_ROOTS)
	if (queryKeyLabels(query.queryKey).some(label => denied.has(label))) {
		return false
	}

	return shouldDehydrateQuery(query)
}

/**
 * Creates a QueryClient with oRPC-compatible key hashing, dehydration/hydration,
 * and registered offline mutation defaults.
 */
/**
 * Retry server and network failures up to three times, but never a client
 * error: a 401, 403 or 404 gives the same answer again, and each forbidden
 * call is written to the audit log. 408 and 429 are worth retrying.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
	const status = (error as { status?: unknown } | null)?.status
	if (
		typeof status === "number" &&
		status >= 400 &&
		status < 500 &&
		status !== 408 &&
		status !== 429
	) {
		return false
	}
	return failureCount < 3
}

export const createQueryClient = () => {
	const client = new QueryClient({
		defaultOptions: {
			queries: {
				queryKeyHashFn(queryKey) {
					const [json, meta] = serializer.serialize(queryKey)
					return JSON.stringify({ json, meta })
				},
				networkMode: "offlineFirst",
				staleTime: 30 * 1000,
				retry: shouldRetryQuery,
				gcTime: 1000 * 60 * 60 * 24,
			},
			mutations: {
				networkMode: "online",
			},
			dehydrate: {
				shouldDehydrateQuery,
				shouldDehydrateMutation,
				serializeData: serializeQueryData,
			},
			hydrate: {
				deserializeData: deserializeQueryData,
			},
		},
	})

	registerOfflineMutationDefaults(client)
	return client
}

const getServerQueryClient = cache(createQueryClient)

let clientQueryClientSingleton: QueryClient | undefined = undefined

/**
 * Returns a QueryClient: per-request cached on server, singleton on client.
 */
export const getQueryClient = () => {
	if (isServer) return getServerQueryClient()
	clientQueryClientSingleton ??= createQueryClient()
	return clientQueryClientSingleton
}
