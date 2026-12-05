"use client"

import { useQuery } from "@tanstack/react-query"

import type { DemoModeStatus } from "@repo/contracts"

import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** How long one answer is trusted before asking again. */
const STALE_MS = 5 * 60_000

/**
 * RON-290: whether the API runs in demo mode, for the banner. Public, no
 * session. Under the "payments" root so it is never saved to browser storage
 * (NON_PERSISTED_QUERY_ROOTS): a stale "on" must not outlive the switch.
 * An unreachable API is treated as "off"; the banner then simply does not show.
 */
export function useDemoModeQuery() {
	return useQuery({
		queryKey: ["payments", "demo-mode"],
		staleTime: STALE_MS,
		retry: 1,
		queryFn: async (): Promise<DemoModeStatus> => {
			const response = await fetch(`${API_BASE}/mobile/demo-mode`)
			if (!response.ok) return { demoMode: false, demoBannerText: null }
			return (await response.json()) as DemoModeStatus
		},
	})
}
