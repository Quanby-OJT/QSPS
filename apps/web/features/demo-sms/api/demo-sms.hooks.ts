"use client"

import { useQuery } from "@tanstack/react-query"

import { DemoSmsInboxSchema, type DemoSmsInbox } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** How often the open inbox checks for new messages. */
export const DEMO_SMS_REFRESH_MS = 5_000

export const demoSmsKeys = {
	all: ["demo-sms"] as const,
	inbox: (recipient: string) => ["demo-sms", "inbox", recipient] as const,
}

/**
 * RON-289: `null` when the backend has no inbox (DEMO_MODE off answers 404),
 * so callers can hide every demo control instead of showing an error.
 */
export async function fetchDemoSmsInbox(recipient = ""): Promise<DemoSmsInbox | null> {
	const query = recipient ? `?${new URLSearchParams({ recipient }).toString()}` : ""
	const response = await fetch(`${API_BASE}/demo/sms${query}`, { credentials: "include" })
	if (response.status === 404) return null
	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			const body = (await response.json()) as { message?: string }
			message = body?.message ?? message
		} catch {
			// Error bodies may be empty or non-JSON.
		}
		throw new ApiError(response.status, message)
	}
	return DemoSmsInboxSchema.parse(await response.json())
}

/** The Demo SMS inbox, refreshed while open. */
export function useDemoSmsInboxQuery(recipient: string, enabled = true) {
	return useQuery({
		queryKey: demoSmsKeys.inbox(recipient),
		queryFn: () => fetchDemoSmsInbox(recipient),
		enabled,
		retry: false,
		refetchInterval: query => (query.state.data === null ? false : DEMO_SMS_REFRESH_MS),
	})
}

/** Whether the backend runs in demo mode, for the sidebar block. Checked once. */
export function useDemoSmsAvailableQuery(enabled: boolean) {
	return useQuery({
		queryKey: [...demoSmsKeys.all, "available"],
		queryFn: async () => (await fetchDemoSmsInbox()) !== null,
		enabled,
		retry: false,
		staleTime: Infinity,
		refetchOnWindowFocus: false,
	})
}
