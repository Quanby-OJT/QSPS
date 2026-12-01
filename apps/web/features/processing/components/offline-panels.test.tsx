import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { writeCacheIdentity } from "@/services/tanstack-query/cache-persistence"
import {
	offlineMutationKeys,
	stampOfflineVariables,
	type OfflineAssessmentVariables,
} from "@/features/processing/api/offline-mutations"

import { OFFLINE_PERMISSION_EXPLANATION, OfflineBanner } from "./offline-banner"
import { PendingOperationsPanel } from "./pending-operations-panel"

function setOnLine(value: boolean) {
	vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value)
}

function goOffline() {
	setOnLine(false)
	act(() => {
		window.dispatchEvent(new Event("offline"))
	})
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

describe("OfflineBanner (OFF-1)", () => {
	it("stays hidden while online", () => {
		render(<OfflineBanner canUseOffline />)
		expect(screen.queryByText(/you are offline/i)).not.toBeInTheDocument()
	})

	it("tells permitted staff their entries stay on this device", async () => {
		render(<OfflineBanner canUseOffline />)
		goOffline()
		expect(await screen.findByText(/you are offline/i)).toBeInTheDocument()
		expect(screen.getByText(/encrypted on this device/i)).toBeInTheDocument()
		expect(screen.queryByText(OFFLINE_PERMISSION_EXPLANATION)).not.toBeInTheDocument()
	})

	it("explains the missing permission to staff without processing.offline:use", async () => {
		render(<OfflineBanner canUseOffline={false} />)
		goOffline()
		expect(await screen.findByText(/you are offline/i)).toBeInTheDocument()
		expect(screen.getByText(OFFLINE_PERMISSION_EXPLANATION)).toBeInTheDocument()
	})
})

describe("PendingOperationsPanel (OFF-1)", () => {
	it("renders nothing when nothing is queued", () => {
		writeCacheIdentity("officer-1")
		const client = new QueryClient()
		const { container } = render(
			<QueryClientProvider client={client}>
				<PendingOperationsPanel />
			</QueryClientProvider>
		)
		expect(container).toBeEmptyDOMElement()
	})

	it("lists the signed-in user's queued entry with its operation ID and Manila time", async () => {
		writeCacheIdentity("officer-1")
		const client = new QueryClient()
		const variables = stampOfflineVariables({
			op: {
				clientOpId: "33333333-3333-3333-3333-333333333333",
				createdAt: "2026-12-01T01:00:00.000Z",
				summary: "Assessment: Juan Dela Cruz",
			},
			bookingItemId: 44,
			referenceNumber: "QSPS-261201-AB12CD",
			clientName: "Juan Dela Cruz",
			serviceName: "Physical Examination",
			outcome: "cleared",
			notes: "",
			corrections: {},
		} satisfies OfflineAssessmentVariables)
		const mutation = client
			.getMutationCache()
			.build(client, { mutationKey: offlineMutationKeys.assessmentRecord })
		mutation.state = {
			...mutation.state,
			isPaused: true,
			status: "pending",
			variables,
		} as typeof mutation.state

		render(
			<QueryClientProvider client={client}>
				<PendingOperationsPanel />
			</QueryClientProvider>
		)

		expect(await screen.findByText("Assessment: Juan Dela Cruz")).toBeInTheDocument()
		expect(screen.getByText(/33333333-3333-3333-3333-333333333333/)).toBeInTheDocument()
		expect(screen.getByText(/9:00/)).toBeInTheDocument()
		expect(screen.getByText("Queued offline")).toBeInTheDocument()
	})
})
