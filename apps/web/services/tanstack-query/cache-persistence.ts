/**
 * Identity-scoped, encrypted persistence for the TanStack Query cache.
 *
 * Three controls live here:
 *  1. `NON_PERSISTED_QUERY_ROOTS` — an exclusion list; sensitive roots never
 *     reach disk in the first place (see `shouldPersistQuery` in query-client).
 *  2. Identity-scoped, AES-GCM encrypted storage — user A's snapshot is
 *     encrypted with a per-user key derived at sign-in and unreachable from
 *     user B's session even if a purge never ran (crash, expired cookie).
 *  3. `purgePersistedCache()` — wipes both the encrypted cache buckets and the
 *     per-user encryption keys on sign-out.
 */

import { dehydrate } from "@tanstack/react-query"
import { del, get, keys, set } from "idb-keyval"

import {
	decryptOfflinePayload,
	encryptOfflinePayload,
	wipeOfflineKeys,
} from "./offline-crypto"
import { isPersistedCacheRestoring } from "./persisted-cache-restore"
import {
	getQueryClient,
	serializeQueryData,
	shouldDehydrateMutation,
	shouldPersistQuery,
} from "./query-client"

/** Prefix for every cache bucket this app writes to IndexedDB. */
export const PERSISTED_CACHE_KEY_PREFIX = "qsps-query-cache"

/**
 * The persister's default key is what was used before identity scoping.
 * Purged alongside our own buckets so upgrading clients don't keep a
 * pre-fix snapshot on disk forever.
 */
export const LEGACY_PERSISTED_CACHE_KEY = "REACT_QUERY_OFFLINE_CACHE"

/**
 * Bump on any change to persisted shapes (query keys, serializer, this module)
 * to discard every existing snapshot. TanStack drops a restored cache whose
 * buster differs from the current one.
 */
export const PERSISTED_CACHE_BUSTER = "wc1-2"

/**
 * How long a restored snapshot may be. Deliberately far below the 24h `gcTime`
 * the in-memory cache uses: an unattended browser should not repaint a
 * yesterday-old view of someone's data.
 */
export const PERSISTED_CACHE_MAX_AGE = 1000 * 60 * 60 * 2 // 2 hours

/** Bucket used before any session is known, and after sign-out. */
export const ANONYMOUS_CACHE_IDENTITY = "anon"

/** localStorage slot holding the *hashed* id of the last known signed-in user. */
const IDENTITY_STORAGE_KEY = "qsps-cache-identity"

/**
 * FNV-1a. Namespaces cache buckets and keeps the raw user id out of
 * localStorage.
 */
function hashIdentity(userId: string): string {
	let hash = 0x811c9dc5
	for (let i = 0; i < userId.length; i++) {
		hash ^= userId.charCodeAt(i)
		hash = Math.imul(hash, 0x01000193) >>> 0
	}
	return hash.toString(36)
}

/** The IndexedDB key for a given identity. */
export function persistedCacheKeyFor(identity: string): string {
	return `${PERSISTED_CACHE_KEY_PREFIX}:${identity}`
}

/**
 * Dehydrate options shared by `PersistQueryClientProvider` and the flush
 * below.
 */
export const persistedQueryCacheOptions = {
	shouldDehydrateQuery: (query: Parameters<typeof shouldPersistQuery>[0]) =>
		query.state.status === "success" && shouldPersistQuery(query),
	shouldDehydrateMutation,
	serializeData: serializeQueryData,
	buster: PERSISTED_CACHE_BUSTER,
}

/**
 * Write the current query cache to IndexedDB immediately.
 */
export async function flushPersistedQueryCache(): Promise<void> {
	try {
		if (typeof window === "undefined") return
		if (isPersistedCacheRestoring()) return

		const clientState = dehydrate(getQueryClient(), {
			shouldDehydrateQuery: persistedQueryCacheOptions.shouldDehydrateQuery,
			shouldDehydrateMutation: persistedQueryCacheOptions.shouldDehydrateMutation,
			serializeData: persistedQueryCacheOptions.serializeData,
		})
		const payload = {
			buster: persistedQueryCacheOptions.buster,
			timestamp: Date.now(),
			clientState,
		}

		await createIdentityScopedStorage({
			get: key => get<string>(key),
			set: (key, value) => set(key, value),
			del: key => del(key),
		}).setItem(PERSISTED_CACHE_KEY_PREFIX, JSON.stringify(payload))
	} catch {
		// The caller reloads either way. Nothing is written to the console.
	}
}

/**
 * Current cache identity, read synchronously so the persister can derive its
 * key on every storage call without waiting on a session round-trip.
 */
export function readCacheIdentity(): string {
	if (typeof window === "undefined") return ANONYMOUS_CACHE_IDENTITY

	try {
		return window.localStorage.getItem(IDENTITY_STORAGE_KEY) || ANONYMOUS_CACHE_IDENTITY
	} catch {
		return ANONYMOUS_CACHE_IDENTITY
	}
}

/** Record (or clear, with `null`) the identity that owns the persisted cache. */
export function writeCacheIdentity(userId: string | null | undefined): void {
	if (typeof window === "undefined") return

	try {
		if (!userId) {
			window.localStorage.removeItem(IDENTITY_STORAGE_KEY)
			return
		}
		window.localStorage.setItem(IDENTITY_STORAGE_KEY, hashIdentity(userId))
	} catch {
		// Storage unavailable — the anonymous bucket is the safe default.
	}
}

/**
 * Storage adapter for `createAsyncStoragePersister` that scopes snapshots per
 * user identity and encrypts/decrypts payloads at rest using the user's
 * offline encryption key.
 */
export function createIdentityScopedStorage(idb: {
	get: (key: string) => Promise<string | undefined>
	set: (key: string, value: string) => Promise<void>
	del: (key: string) => Promise<void>
}) {
	const scoped = (key: string) => `${key}:${readCacheIdentity()}`

	return {
		getItem: async (key: string) => {
			const identity = readCacheIdentity()
			const raw = await idb.get(scoped(key))
			if (!raw) return null
			return decryptOfflinePayload(raw, identity)
		},
		setItem: async (key: string, value: string) => {
			const identity = readCacheIdentity()
			const encrypted = await encryptOfflinePayload(value, identity)
			await idb.set(scoped(key), encrypted)
		},
		removeItem: (key: string) => idb.del(scoped(key)),
	}
}

/** True for any IndexedDB key this app owns, including the previous default. */
export function isPersistedCacheKey(key: IDBValidKey): key is string {
	return (
		typeof key === "string" &&
		(key === LEGACY_PERSISTED_CACHE_KEY || key.startsWith(`${PERSISTED_CACHE_KEY_PREFIX}:`))
	)
}

/**
 * Delete every cache bucket and offline encryption key from IndexedDB on
 * sign-out.
 */
export async function purgePersistedCache(attempts = 3): Promise<void> {
	if (typeof window === "undefined") return

	let lastError: unknown

	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			const storedKeys = await keys()
			await Promise.all(storedKeys.filter(isPersistedCacheKey).map(key => del(key)))
			await wipeOfflineKeys()
			return
		} catch (error) {
			lastError = error
		}
	}

	throw lastError instanceof Error
		? lastError
		: new Error("Failed to purge the persisted query cache")
}