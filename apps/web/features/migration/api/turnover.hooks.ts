"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { TurnoverExport, TurnoverExportList } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`
const LIVE_REFRESH_MS = 3000

type ErrorBody = {
	message?: string
	error?: { message?: string }
	data?: { issues?: { message?: string }[] }
}

async function toApiError(response: Response): Promise<ApiError> {
	let message = `Request failed (${response.status})`
	try {
		const body = (await response.json()) as ErrorBody
		message = body?.data?.issues?.[0]?.message ?? body?.message ?? body?.error?.message ?? message
	} catch {
		// Error bodies may be empty or non-JSON.
	}
	return new ApiError(response.status, message)
}

/** A refusal will not change on retry, and each retried 403 is audited again. */
function retryUnlessRefused(failureCount: number, error: Error): boolean {
	if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false
	return failureCount < 3
}

export const turnoverKeys = { all: ["turnover-exports"] as const }

/** MIG-6: the newest exports and whether BOQ's key is set. Needs migration.exports:create. */
export function useTurnoverExportsQuery() {
	return useQuery({
		queryKey: turnoverKeys.all,
		retry: retryUnlessRefused,
		queryFn: async () => {
			const response = await fetch(`${API_BASE}/migration/turnover-exports`, {
				credentials: "include",
			})
			if (!response.ok) throw await toApiError(response)
			return (await response.json()) as TurnoverExportList
		},
		refetchInterval: query =>
			query.state.data?.exports.some(item => item.status === "queued" || item.status === "running")
				? LIVE_REFRESH_MS
				: false,
	})
}

export function useRequestTurnoverMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async () => {
			const response = await fetch(`${API_BASE}/migration/turnover-exports`, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: "{}",
			})
			if (!response.ok) throw await toApiError(response)
			return (await response.json()) as TurnoverExport
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: turnoverKeys.all })
		},
	})
}

/** Downloads the encrypted archive (requester only; audited by the API). */
export async function downloadTurnoverExport(id: number): Promise<void> {
	const response = await fetch(`${API_BASE}/migration/turnover-exports/${id}/download`, {
		credentials: "include",
	})
	if (!response.ok) throw await toApiError(response)
	const blob = await response.blob()
	const disposition = response.headers.get("content-disposition") ?? ""
	const fileName =
		/filename="([^"]+)"/.exec(disposition)?.[1] ?? `qsps-turnover-${id}.qsps-turnover`
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	document.body.appendChild(link)
	link.click()
	link.remove()
	URL.revokeObjectURL(url)
}
