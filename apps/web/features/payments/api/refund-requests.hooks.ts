"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	RefundRequestListSchema,
	type DecideRefundRequestInput,
	type FileRefundRequestInput,
	type RefundRequestActionResult,
	type RefundRequestList,
	type RefundRequestStatus,
	type SettleRefundRequestInput,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** Under the "payments" root, so these lists are never saved to browser storage. */
export const refundRequestKeys = {
	all: ["payments", "refund-requests"] as const,
	list: (status: RefundRequestStatus | "all") => ["payments", "refund-requests", status] as const,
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

async function post<T>(path: string, body: unknown): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

/** PAY-7: refund and forfeiture requests in the caller's Scope, newest first. */
export function useRefundRequestsQuery(status: RefundRequestStatus | "all") {
	return useQuery({
		queryKey: refundRequestKeys.list(status),
		retry: retryUnlessClientError,
		queryFn: async (): Promise<RefundRequestList> => {
			const query = status === "all" ? "" : `?status=${status}`
			const response = await fetch(`${API_BASE}/refund-requests${query}`, {
				credentials: "include",
			})
			if (!response.ok) throw await readError(response)
			// Dates arrive as text; the schema turns them back into Dates.
			return RefundRequestListSchema.parse(await response.json())
		},
	})
}

function useRefundMutation<TInput>(send: (input: TInput) => Promise<RefundRequestActionResult>) {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: send,
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: refundRequestKeys.all }),
	})
}

/** File a refund or forfeiture against a paid booking. */
export function useFileRefundRequestMutation() {
	return useRefundMutation((input: FileRefundRequestInput) =>
		post<RefundRequestActionResult>("/refund-requests", input)
	)
}

/** Approve or reject a request someone else filed. */
export function useDecideRefundRequestMutation() {
	return useRefundMutation(({ id, ...body }: DecideRefundRequestInput) =>
		post<RefundRequestActionResult>(`/refund-requests/${id}/decide`, body)
	)
}

/** Record the reference of a refund paid out outside QSPS. */
export function useSettleRefundRequestMutation() {
	return useRefundMutation(({ id, ...body }: SettleRefundRequestInput) =>
		post<RefundRequestActionResult>(`/refund-requests/${id}/settle`, body)
	)
}
