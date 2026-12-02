"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	ResolveSyncOperationInput,
	SyncMonitorResponse,
	SyncOperationResult,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

async function syncApiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		...init,
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
	})
	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			const body = (await response.json()) as { message?: string; error?: { message?: string } }
			message = body?.message ?? body?.error?.message ?? message
		} catch {
			// Error bodies may be empty or non-JSON.
		}
		throw new ApiError(response.status, message)
	}
	return (await response.json()) as T
}

export const syncMonitorKey = ["processing", "sync-monitor"] as const

export function useSyncMonitorQuery() {
	return useQuery({
		queryKey: syncMonitorKey,
		queryFn: () => syncApiFetch<SyncMonitorResponse>("/processing/sync"),
		refetchInterval: 30_000,
	})
}

export function useResolveSyncMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (input: ResolveSyncOperationInput) =>
			syncApiFetch<SyncOperationResult>(`/processing/sync/${input.clientOpId}/resolution`, {
				method: "POST",
				body: JSON.stringify(input),
			}),
		onSuccess: result => {
			if (result.status === "applied" || result.status === "discarded") {
				for (const mutation of queryClient.getMutationCache().getAll()) {
					const variables = mutation.state.variables as { op?: { clientOpId?: string } } | undefined
					if (variables?.op?.clientOpId === result.clientOpId) {
						queryClient.getMutationCache().remove(mutation)
					}
				}
			}
			void queryClient.invalidateQueries({ queryKey: syncMonitorKey })
			void queryClient.invalidateQueries({ queryKey: ["processing"] })
		},
	})
}
