"use client"

import { useMutation, useQuery } from "@tanstack/react-query"

import {
	ArchivedNotificationsResponseSchema,
	ArchivedPaymentEventsResponseSchema,
	ArchiveExportResponseSchema,
	type ArchivedNotificationsResponse,
	type ArchivedPaymentEventsResponse,
	type ArchiveExportRequest,
	type ArchiveExportResponse,
	type ArchiveRetrievalClass,
	type ArchiveSearchRequest,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

async function apiGet(path: string): Promise<unknown> {
	const response = await fetch(`${API_BASE}${path}`, { credentials: "include" })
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
	return response.json()
}

/** `?from=...&to=...&reference=...`, leaving out what is empty. */
export function archiveQueryString(params: Record<string, string | undefined>): string {
	const search = new URLSearchParams()
	for (const [key, value] of Object.entries(params)) if (value) search.set(key, value)
	const text = search.toString()
	return text ? `?${text}` : ""
}

export type ArchiveSearchResult =
	| ({ dataClass: "notifications" } & ArchivedNotificationsResponse)
	| ({ dataClass: "payment_events" } & ArchivedPaymentEventsResponse)

export const archiveKeys = {
	search: (dataClass: ArchiveRetrievalClass, filter: ArchiveSearchRequest) =>
		["archive", dataClass, filter] as const,
}

/**
 * RON-244: one search of archived notifications or payment events. Runs only
 * when a search was submitted (`filter` not null): every search is audited.
 */
export function useArchiveSearchQuery(
	dataClass: ArchiveRetrievalClass,
	filter: ArchiveSearchRequest | null
) {
	return useQuery({
		queryKey: archiveKeys.search(dataClass, filter ?? {}),
		enabled: filter !== null,
		queryFn: async (): Promise<ArchiveSearchResult> => {
			const query = archiveQueryString({ ...filter })
			if (dataClass === "notifications") {
				const body = ArchivedNotificationsResponseSchema.parse(
					await apiGet(`/archive/notifications${query}`)
				)
				return { dataClass, ...body }
			}
			const body = ArchivedPaymentEventsResponseSchema.parse(
				await apiGet(`/archive/payment-events${query}`)
			)
			return { dataClass, ...body }
		},
		retry: false,
		refetchOnWindowFocus: false,
		staleTime: Infinity,
	})
}

/** RON-244: download the same matches as CSV. The export is itself audited. */
export function useArchiveExportMutation() {
	return useMutation({
		mutationFn: async (request: ArchiveExportRequest): Promise<ArchiveExportResponse> => {
			const res = ArchiveExportResponseSchema.parse(
				await apiGet(`/archive/export${archiveQueryString({ ...request })}`)
			)
			const binary = atob(res.contentBase64)
			const bytes = new Uint8Array(binary.length)
			for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
			const url = URL.createObjectURL(new Blob([bytes], { type: res.mimeType }))
			const link = document.createElement("a")
			link.href = url
			link.download = res.fileName
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			return res
		},
	})
}
