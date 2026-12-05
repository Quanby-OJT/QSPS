"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { z } from "zod"

import {
	ChangeApprovalSettingSchema,
	ChangeApproversSchema,
	ChangeRequestSchema,
	type ChangeApprovalSetting,
	type ChangeRequest,
	type ChangeRequestStatus,
	type SetChangeApprovalSetting,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

async function apiFetch(path: string, init?: RequestInit): Promise<unknown> {
	const response = await fetch(`${API_BASE}${path}`, {
		...init,
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
	})
	if (!response.ok) {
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
		throw new ApiError(response.status, message)
	}
	return response.json()
}

export const changeRequestKeys = {
	all: ["change-requests"] as const,
	list: (status: ChangeRequestStatus) => ["change-requests", "list", status] as const,
	settings: ["change-requests", "settings"] as const,
	approvers: ["change-requests", "approvers"] as const,
}

/**
 * RON-254 (R209): how many active staff can approve held changes. Ask only
 * when the caller holds settings.changes:approve, so nobody else gets a 403.
 */
export function useChangeApproversQuery(enabled: boolean) {
	return useQuery({
		queryKey: changeRequestKeys.approvers,
		queryFn: async () =>
			ChangeApproversSchema.parse(await apiFetch("/settings/change-approval/approvers")),
		enabled,
		staleTime: 60_000,
	})
}

/** ADM-10: held configuration changes. Needs settings.changes:approve. */
export function useChangeRequestsQuery(status: ChangeRequestStatus) {
	return useQuery({
		queryKey: changeRequestKeys.list(status),
		queryFn: async (): Promise<ChangeRequest[]> =>
			z
				.array(ChangeRequestSchema)
				.parse(await apiFetch(`/settings/change-requests?status=${status}`)),
	})
}

export function useApproveChangeRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (id: number): Promise<ChangeRequest> =>
			ChangeRequestSchema.parse(
				await apiFetch(`/settings/change-requests/${id}/approve`, { method: "POST", body: "{}" })
			),
		// The change is now live, so every settings screen re-reads what it shows.
		onSuccess: () => queryClient.invalidateQueries(),
	})
}

export function useRejectChangeRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: { id: number; reason: string }): Promise<ChangeRequest> =>
			ChangeRequestSchema.parse(
				await apiFetch(`/settings/change-requests/${input.id}/reject`, {
					method: "POST",
					body: JSON.stringify({ reason: input.reason }),
				})
			),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: changeRequestKeys.all }),
	})
}

export function useChangeApprovalSettingsQuery() {
	return useQuery({
		queryKey: changeRequestKeys.settings,
		queryFn: async (): Promise<ChangeApprovalSetting[]> =>
			z.array(ChangeApprovalSettingSchema).parse(await apiFetch("/settings/change-approval")),
	})
}

export function useSetChangeApprovalSettingMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: SetChangeApprovalSetting): Promise<ChangeApprovalSetting[]> =>
			z.array(ChangeApprovalSettingSchema).parse(
				await apiFetch("/settings/change-approval", {
					method: "PUT",
					body: JSON.stringify(input),
				})
			),
		onSuccess: settings => {
			queryClient.setQueryData(changeRequestKeys.settings, settings)
			// RON-253: switching approval off adds a waiting request to the list.
			void queryClient.invalidateQueries({ queryKey: ["change-requests", "list"] })
		},
	})
}
