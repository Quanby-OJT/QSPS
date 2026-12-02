"use client"

import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { AccountDeletionInfo, DeleteAccountInput, DeleteAccountResult } from "@repo/contracts"

import { resetAnalyticsIdentity } from "@/services/analytics/posthog-identity"
import {
	purgePersistedCache,
	writeCacheIdentity,
} from "@/services/tanstack-query/cache-persistence"
import { apiFetch } from "@/features/auth/two-factor/api/sms.hooks"

export const accountDeletionKeys = {
	info: ["me", "account-deletion"] as const,
}

/** AUTH-5: whether this account may delete itself, and what it must confirm with. */
export function useAccountDeletionInfoQuery() {
	return useQuery({
		queryKey: accountDeletionKeys.info,
		queryFn: () => apiFetch<AccountDeletionInfo>("/me/account/deletion"),
	})
}

/**
 * AUTH-5: delete my account. The server ends every session, so this browser is
 * cleared the same way sign-out clears it before going home.
 */
export function useDeleteAccountMutation() {
	const router = useRouter()
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: DeleteAccountInput) => {
			const result = await apiFetch<DeleteAccountResult>("/me/account/delete", {
				method: "POST",
				body: JSON.stringify(input),
			})
			queryClient.clear()
			await purgePersistedCache()
			writeCacheIdentity(null)
			resetAnalyticsIdentity()
			return result
		},
		onSuccess: () => {
			router.push("/")
			router.refresh()
		},
	})
}
