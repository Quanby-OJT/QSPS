"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { ImportBatch, ImportEntity, ImportRowsPage, ImportRowStatus } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`
/** How often a running import is re-read. */
const LIVE_REFRESH_MS = 2000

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

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		...init,
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
	})
	if (!response.ok) throw await toApiError(response)
	return (await response.json()) as T
}

/** A refusal or a missing batch will not change on retry, and each retry of a 403 is audited again. */
function retryUnlessRefused(failureCount: number, error: Error): boolean {
	if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false
	return failureCount < 3
}
export const importKeys = {
	all: ["import-batches"] as const,
	batch: (id: number) => ["import-batches", id] as const,
	rows: (id: number, status: ImportRowStatus | undefined, page: number) =>
		["import-batches", id, "rows", status ?? "all", page] as const,
}

/** MIG-1: the 50 newest batches. Needs migration.imports:manage. */
export function useImportBatchesQuery() {
	return useQuery({
		queryKey: importKeys.all,
		retry: retryUnlessRefused,
		queryFn: () => apiFetch<ImportBatch[]>("/migration/import-batches"),
		refetchInterval: query =>
			query.state.data?.some(batch => batch.status === "committing") ? LIVE_REFRESH_MS : false,
	})
}

export function useImportBatchQuery(id: number) {
	const queryClient = useQueryClient()
	return useQuery({
		queryKey: importKeys.batch(id),
		retry: retryUnlessRefused,
		queryFn: async () => {
			const before = queryClient.getQueryData<ImportBatch>(importKeys.batch(id))
			const batch = await apiFetch<ImportBatch>(`/migration/import-batches/${id}`)
			// MIG-3: rows stop polling when the commit ends, so read them once more for their final status.
			if (before?.status === "committing" && batch.status !== "committing") {
				void queryClient.invalidateQueries({ queryKey: [...importKeys.batch(id), "rows"] })
			}
			return batch
		},
		refetchInterval: query => (query.state.data?.status === "committing" ? LIVE_REFRESH_MS : false),
	})
}

export function useImportRowsQuery(
	id: number,
	status: ImportRowStatus | undefined,
	page: number,
	live: boolean
) {
	return useQuery({
		queryKey: importKeys.rows(id, status, page),
		retry: retryUnlessRefused,
		queryFn: () => {
			const params = new URLSearchParams({ page: String(page) })
			if (status) params.set("status", status)
			return apiFetch<ImportRowsPage>(`/migration/import-batches/${id}/rows?${params}`)
		},
		placeholderData: keepPreviousData,
		refetchInterval: live ? LIVE_REFRESH_MS : false,
	})
}

/** Uploads the file as multipart; the API runs the dry-run and returns the batch. */
export function useCreateImportBatchMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: { entity: ImportEntity; file: File }) => {
			const body = new FormData()
			body.append("entity", input.entity)
			body.append("file", input.file)
			const response = await fetch(`${API_BASE}/migration/import-batches`, {
				method: "POST",
				body,
				credentials: "include",
			})
			if (!response.ok) throw await toApiError(response)
			return (await response.json()) as ImportBatch
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: importKeys.all })
		},
	})
}

export function useCommitImportBatchMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (id: number) =>
			apiFetch<ImportBatch>(`/migration/import-batches/${id}/commit`, {
				method: "POST",
				body: "{}",
			}),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: importKeys.all })
		},
	})
}

/** Downloads the reconciliation CSV (audited by the API). */
export async function downloadImportReport(id: number): Promise<void> {
	const response = await fetch(`${API_BASE}/migration/import-batches/${id}/report`, {
		credentials: "include",
	})
	if (!response.ok) throw await toApiError(response)
	const blob = await response.blob()
	const disposition = response.headers.get("content-disposition") ?? ""
	const fileName =
		/filename="([^"]+)"/.exec(disposition)?.[1] ?? `import-batch-${id}-reconciliation.csv`
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	document.body.appendChild(link)
	link.click()
	link.remove()
	URL.revokeObjectURL(url)
}
