"use client"

import * as React from "react"
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister"
import {
	dehydrate,
	HydrationBoundary,
	QueryClientProvider,
	type QueryClient,
} from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client"
import { del, get, set } from "idb-keyval"
import { toast } from "sonner"

import { resumeInterruptedOfflineMutations } from "@/features/processing/api/offline-mutations"
import { setupOnlineManagerBridge } from "@/features/pwa/lib/online-manager-bridge"

import {
	ANONYMOUS_CACHE_IDENTITY,
	createIdentityScopedStorage,
	PERSISTED_CACHE_KEY_PREFIX,
	PERSISTED_CACHE_MAX_AGE,
	persistedQueryCacheOptions,
	readCacheIdentity,
	writeCacheIdentity,
} from "./cache-persistence"
import { ensureOfflineKey } from "./offline-crypto"
import { discardForeignPausedMutations } from "./paused-mutation-identity"
import { markPersistedCacheRestored, markPersistedCacheRestoring } from "./persisted-cache-restore"
import { deserializeQueryData, getQueryClient } from "./query-client"

function createIdbPersister() {
	if (typeof window === "undefined") return null

	return createAsyncStoragePersister({
		key: PERSISTED_CACHE_KEY_PREFIX,
		storage: createIdentityScopedStorage({
			get: key => get<string>(key),
			set: (key, value) => set(key, value),
			del: key => del(key),
		}),
	})
}

/**
 * Records which user owns the persisted cache and derives their per-user
 * offline encryption key.
 */
export function CacheIdentityStamp({ userId }: Readonly<{ userId: string | null }>) {
	const queryClient = getQueryClient()

	React.useState(() => writeCacheIdentity(userId))

	React.useEffect(() => {
		const previous = readCacheIdentity()
		writeCacheIdentity(userId)
		const next = readCacheIdentity()

		if (userId) {
			void ensureOfflineKey(next)
		}

		if (previous !== next && previous !== ANONYMOUS_CACHE_IDENTITY) {
			queryClient.clear()
		}
	}, [userId, queryClient])

	return null
}

export function QueryProvider({ children }: Readonly<{ children: React.ReactNode }>) {
	const queryClient = getQueryClient()
	const [persister] = React.useState(createIdbPersister)

	const restoreArmed = React.useRef<true | null>(null)
	if (restoreArmed.current === null) {
		restoreArmed.current = true
		if (persister) markPersistedCacheRestoring()
	}

	React.useEffect(() => {
		setupOnlineManagerBridge()
	}, [])

	if (!persister) {
		return (
			<QueryClientProvider client={queryClient}>
				{children}
				<ReactQueryDevtools />
			</QueryClientProvider>
		)
	}

	return (
		<PersistQueryClientProvider
			client={queryClient}
			persistOptions={{
				persister,
				maxAge: PERSISTED_CACHE_MAX_AGE,
				buster: persistedQueryCacheOptions.buster,
				dehydrateOptions: {
					shouldDehydrateQuery: persistedQueryCacheOptions.shouldDehydrateQuery,
					shouldDehydrateMutation: persistedQueryCacheOptions.shouldDehydrateMutation,
					serializeData: persistedQueryCacheOptions.serializeData,
				},
				hydrateOptions: {
					defaultOptions: {
						deserializeData: deserializeQueryData,
					},
				},
			}}
			onSuccess={() => {
				markPersistedCacheRestored()

				const discarded = discardForeignPausedMutations(queryClient)
				if (discarded > 0) {
					toast.warning(
						discarded === 1
							? "1 offline change from a previous session was discarded."
							: `${discarded} offline changes from a previous session were discarded.`,
						{ id: "paused-mutations-discarded" }
					)
				}

				resumeInterruptedOfflineMutations(queryClient)
				void queryClient.resumePausedMutations()
			}}
			onError={() => {
				markPersistedCacheRestored()
			}}
		>
			{children}
			<ReactQueryDevtools />
		</PersistQueryClientProvider>
	)
}

interface HydrateClientProps {
	children: React.ReactNode
	client: QueryClient
}

export function HydrateClient({ children, client }: HydrateClientProps) {
	return <HydrationBoundary state={dehydrate(client)}>{children}</HydrationBoundary>
}
