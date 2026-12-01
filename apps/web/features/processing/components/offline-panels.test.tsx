import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
	offlineMutationKeys,
	stampOfflineVariables,
	type OfflineAssessmentVariables,
} from "@/features/processing/api/offline-mutations"
import { writeCacheIdentity } from "@/services/tanstack-query/cache-persistence"

import { OFFLINE_PERMISSION_EXPLANATION, OfflineBanner } from "./offline-banner"
import { PendingOperationsPanel } from "./pending-operations-panel"

function setOnLine(value: boolean) {
	vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value)
}

beforeEach(() => {
	vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", undefined)
	setOnLine(true)
	window.dispatchEvent(new Event("online"))
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
	window.localStorage.clear()
})