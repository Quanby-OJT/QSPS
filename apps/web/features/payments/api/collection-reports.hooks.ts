"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	CollectionOverviewSchema,
	CollectionReportDetailSchema,
	CollectionReportListSchema,
	OpenCollectionDayListSchema,
	type CloseCollectionDayInput,
	type CollectionOverview,
	type CollectionReportDetail,
	type CollectionReportList,
	type CollectionReportStatus,
	type DepositSlipUpload,
	type OpenCollectionDayList,
	type RecordDepositInput,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** Who is looking: the officer at their own days, or a supervisor (PAY-10). */
export type CollectionsMode = "mine" | "supervisor"

/** Under the "payments" root, so these lists are never saved to browser storage. */
export const collectionKeys = {
	all: ["payments", "collections"] as const,
	open: ["payments", "collections", "open"] as const,
	mine: (status: CollectionReportStatus | "all") =>
		["payments", "collections", "mine", status] as const,
	overview: (status: CollectionReportStatus | "all") =>
		["payments", "collections", "overview", status] as const,
	report: (mode: CollectionsMode, id: number) =>
		["payments", "collections", mode, "report", id] as const,
}

async function readError(response: Response): Promise<ApiError> {
	let message = `Request failed (${response.status})`
	try {
		const body = (await response.json()) as {
			message?: string | string[]
			error?: { message?: string }
			data?: { issues?: { message?: string }[] }
		}
		const text = Array.isArray(body?.message) ? body.message[0] : body?.message
		message = body?.data?.issues?.[0]?.message ?? text ?? body?.error?.message ?? message
	} catch {
		// Error bodies may be empty or non-JSON.
	}
	return new ApiError(response.status, message)
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, { credentials: "include", ...init })
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

const postJson = (body: unknown): RequestInit => ({
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(body),
})

/** A 4xx answer (no permission) will not change by asking again. */
function retryUnlessClientError(failureCount: number, error: Error): boolean {
	if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
	return failureCount < 2
}

const statusQuery = (status: CollectionReportStatus | "all") =>
	status === "all" ? "" : `?status=${status}`

/** The signed-in officer's days not closed yet. */
export function useMyOpenDaysQuery() {
	return useQuery({
		queryKey: collectionKeys.open,
		retry: retryUnlessClientError,
		queryFn: async (): Promise<OpenCollectionDayList> =>
			OpenCollectionDayListSchema.parse(await call<unknown>("/my-collections/days/open")),
	})
}

export function useMyReportsQuery(status: CollectionReportStatus | "all") {
	return useQuery({
		queryKey: collectionKeys.mine(status),
		retry: retryUnlessClientError,
		queryFn: async (): Promise<CollectionReportList> =>
			CollectionReportListSchema.parse(
				await call<unknown>(`/my-collections${statusQuery(status)}`)
			),
	})
}

/** Supervisors: closed reports and open days in their Scope. */
export function useCollectionOverviewQuery(status: CollectionReportStatus | "all") {
	return useQuery({
		queryKey: collectionKeys.overview(status),
		retry: retryUnlessClientError,
		queryFn: async (): Promise<CollectionOverview> =>
			CollectionOverviewSchema.parse(
				await call<unknown>(`/collection-reports${statusQuery(status)}`)
			),
	})
}

const reportPath = (mode: CollectionsMode, id: number) =>
	mode === "mine" ? `/my-collections/${id}` : `/collection-reports/${id}`

export function useCollectionReportQuery(mode: CollectionsMode, id: number | null) {
	return useQuery({
		queryKey: collectionKeys.report(mode, id ?? 0),
		enabled: id !== null,
		retry: retryUnlessClientError,
		queryFn: async (): Promise<CollectionReportDetail> =>
			CollectionReportDetailSchema.parse(await call<unknown>(reportPath(mode, id ?? 0))),
	})
}

function useCollectionsMutation<TInput>(send: (input: TInput) => Promise<unknown>) {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: TInput) => CollectionReportDetailSchema.parse(await send(input)),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: collectionKeys.all }),
	})
}

export function useCloseDayMutation() {
	return useCollectionsMutation((input: CloseCollectionDayInput) =>
		call<unknown>("/my-collections", postJson(input))
	)
}

export function useRecordDepositMutation() {
	return useCollectionsMutation(({ id, ...body }: RecordDepositInput) =>
		call<unknown>(`/my-collections/${id}/deposits`, postJson(body))
	)
}

export function useVerifyReportMutation() {
	return useCollectionsMutation((id: number) =>
		call<unknown>(`/collection-reports/${id}/verify`, postJson({}))
	)
}

/** Upload the slip photo or scan; returns the key to record with the deposit. */
export async function uploadDepositSlip(file: File): Promise<DepositSlipUpload> {
	const body = new FormData()
	body.append("file", file)
	return call<DepositSlipUpload>("/my-collections/slips", { method: "POST", body })
}

const filePath = (mode: CollectionsMode, id: number) =>
	mode === "mine" ? `/my-collections/${id}` : `/collection-reports/${id}`

async function fetchFile(path: string): Promise<{ blob: Blob; fileName: string | null }> {
	const response = await fetch(`${API_BASE}${path}`, { credentials: "include" })
	if (!response.ok) throw await readError(response)
	const disposition = response.headers.get("Content-Disposition") ?? ""
	const fileName = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? null
	return { blob: await response.blob(), fileName }
}

/** Download the Report of Collections and Deposits as PDF or Excel. */
export async function downloadCollectionReport(
	mode: CollectionsMode,
	id: number,
	format: "pdf" | "xlsx"
): Promise<void> {
	const { blob, fileName } = await fetchFile(`${filePath(mode, id)}/export?format=${format}`)
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName ?? `report-of-collections-RCD-${id}.${format}`
	document.body.appendChild(link)
	link.click()
	link.remove()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Open a deposit slip in a new tab. The tab is opened during the click (so a
 * popup blocker allows it) and filled once the file arrives; frames are not
 * used because the Content Security Policy only allows the captcha frame.
 */
export async function openDepositSlip(
	mode: CollectionsMode,
	id: number,
	depositId: number
): Promise<void> {
	const tab = window.open("about:blank", "_blank")
	if (!tab) throw new Error("The slip tab was blocked")
	tab.opener = null
	try {
		const { blob } = await fetchFile(`${filePath(mode, id)}/deposits/${depositId}/slip`)
		const url = URL.createObjectURL(blob)
		tab.location.href = url
		window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
	} catch (error) {
		tab.close()
		throw error
	}
}
