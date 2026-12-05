"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	DemoSettlementFileSchema,
	ReconciliationReportSchema,
	SettlementBatchListSchema,
	SettlementBatchSchema,
	SettlementLineSchema,
	type DemoSettlementFile,
	type GenerateDemoSettlementInput,
	type ImportSettlementInput,
	type ReconciliationReport,
	type ReconciliationReportQuery,
	type ResolveSettlementLineInput,
	type SettlementBatch,
	type SettlementBatchList,
	type SettlementLine,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** Under the "payments" root, so these are never saved to browser storage. */
export const settlementKeys = {
	all: ["payments", "settlements"] as const,
	list: ["payments", "settlements", "list"] as const,
	batch: (id: number) => ["payments", "settlements", "batch", id] as const,
	report: (query: ReconciliationReportQuery) =>
		["payments", "settlements", "report", query.dateFrom, query.dateTo] as const,
}

async function readError(response: Response): Promise<ApiError> {
	let message = `Request failed (${response.status})`
	try {
		const body = (await response.json()) as {
			message?: string
			error?: { message?: string }
			data?: { issues?: { message?: string }[] }
		}
		message = body?.data?.issues?.[0]?.message ?? body?.message ?? body?.error?.message ?? message
	} catch {
		// Error bodies may be empty or non-JSON.
	}
	return new ApiError(response.status, message)
}

/** A 4xx answer (no permission) will not change by asking again. */
function retryUnlessClientError(failureCount: number, error: Error): boolean {
	if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
	return failureCount < 2
}

async function getJson(path: string): Promise<unknown> {
	const response = await fetch(`${API_BASE}${path}`, { credentials: "include" })
	if (!response.ok) throw await readError(response)
	return response.json()
}

async function postJson(path: string, body: unknown): Promise<unknown> {
	const response = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
	if (!response.ok) throw await readError(response)
	return response.json()
}

/** RON-287: expected against settled, per day and channel. */
export function useReconciliationReportQuery(query: ReconciliationReportQuery) {
	return useQuery({
		queryKey: settlementKeys.report(query),
		retry: retryUnlessClientError,
		placeholderData: keepPreviousData,
		queryFn: async (): Promise<ReconciliationReport> => {
			const params = new URLSearchParams({ dateFrom: query.dateFrom, dateTo: query.dateTo })
			return ReconciliationReportSchema.parse(await getJson(`/reconciliation-report?${params}`))
		},
	})
}

/** RON-287: imported settlement files, newest day first. */
export function useSettlementBatchesQuery() {
	return useQuery({
		queryKey: settlementKeys.list,
		retry: retryUnlessClientError,
		queryFn: async (): Promise<SettlementBatchList> =>
			SettlementBatchListSchema.parse(await getJson("/settlements")),
	})
}

/** RON-287: one batch with its lines, loaded when opened. */
export function useSettlementBatchQuery(batchId: number | null) {
	return useQuery({
		queryKey: settlementKeys.batch(batchId ?? 0),
		enabled: batchId !== null,
		retry: retryUnlessClientError,
		queryFn: async (): Promise<SettlementBatch> =>
			SettlementBatchSchema.parse(await getJson(`/settlements/${batchId}`)),
	})
}

export function useImportSettlementMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: ImportSettlementInput): Promise<SettlementBatch> =>
			SettlementBatchSchema.parse(await postJson("/settlements/import", input)),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: settlementKeys.all }),
	})
}

export function useResolveSettlementLineMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({ lineId, ...body }: ResolveSettlementLineInput): Promise<SettlementLine> =>
			SettlementLineSchema.parse(await postJson(`/settlements/lines/${lineId}/resolve`, body)),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: settlementKeys.all }),
	})
}

/** Demo only: build a settlement file from demo payments. Nothing is stored. */
export function useGenerateDemoSettlementMutation() {
	return useMutation({
		mutationFn: async (input: GenerateDemoSettlementInput): Promise<DemoSettlementFile> =>
			DemoSettlementFileSchema.parse(await postJson("/settlements/demo-file", input)),
	})
}
