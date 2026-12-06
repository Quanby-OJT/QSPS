import {
	dehydrate,
	hydrate,
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ProcessingItem } from "@repo/contracts"

import {
	createIdentityScopedStorage,
	PERSISTED_CACHE_KEY_PREFIX,
	persistedQueryCacheOptions,
	writeCacheIdentity,
} from "@/services/tanstack-query/cache-persistence"
import { deserializeQueryData } from "@/services/tanstack-query/query-client"
import {
	listPendingOfflineOperations,
	registerOfflineMutationDefaults,
} from "@/features/processing/api/offline-mutations"
import { processingKeys } from "@/features/processing/api/processing.hooks"

import { AssessmentView } from "./assessment-view"
import { OFFLINE_PERMISSION_EXPLANATION } from "./offline-banner"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const idbState = new Map<string, string>()

const storage = createIdentityScopedStorage({
	get: async key => idbState.get(key),
	set: async (key, value) => {
		idbState.set(key, value)
	},
	del: async key => {
		idbState.delete(key)
	},
})

const cachedItem: ProcessingItem = {
	bookingItemId: 44,
	status: "in_assessment",
	booking: {
		id: 10,
		referenceNumber: "QSPS-261201-AB12CD",
		status: "paid",
		kind: "online",
		totalCentavos: 150000,
	},
	paymentStatus: "paid",
	service: {
		id: 2,
		name: "Physical Examination",
		requiresApproval: false,
		documentType: null,
		autoIssue: false,
	},
	document: null,
	location: { id: 1, name: "BOQ Main Manila" },
	startsAt: new Date("2026-12-01T01:00:00.000Z"),
	endsAt: new Date("2026-12-01T02:00:00.000Z"),
	feeCentavos: 150000,
	client: {
		id: "client-1",
		name: "Juan Dela Cruz",
		email: "juan@example.com",
		mobile: "09171234567",
		birthDate: "1990-01-01",
		gender: "Male",
		nationality: "Filipino",
	},
	formAnswers: {},
	assessments: [],
	steps: [],
}

function setOnLine(value: boolean) {
	vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value)
}

beforeEach(() => {
	idbState.clear()
	window.localStorage.clear()
	vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", undefined)
	setOnLine(false)
	onlineManager.setOnline(false)
	writeCacheIdentity("officer-1")
})

afterEach(() => {
	onlineManager.setOnline(true)
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

describe("AssessmentView offline mode (OFF-1)", () => {
	it("shows the offline banner, records an encrypted offline assessment with a client op ID, and survives browser close/reopen while offline", async () => {
		const user = userEvent.setup()
		const client = new QueryClient({
			defaultOptions: {
				queries: { networkMode: "offlineFirst", staleTime: Infinity },
				mutations: { networkMode: "online" },
			},
		})
		registerOfflineMutationDefaults(client)
		client.setQueryData(processingKeys.item(44), cachedItem)

		const { unmount } = render(
			<QueryClientProvider client={client}>
				<AssessmentView bookingItemId={44} canUseOffline />
			</QueryClientProvider>
		)

		expect(await screen.findByText(/you are offline/i)).toBeInTheDocument()
		const submitBtn = screen.getByRole("button", { name: /save assessment offline/i })
		expect(submitBtn).toBeEnabled()

		await user.type(screen.getByLabelText(/notes/i), "All vitals verified offline")
		await user.click(submitBtn)

		await waitFor(() => expect(listPendingOfflineOperations(client)).toHaveLength(1))
		const [pending] = listPendingOfflineOperations(client)
		expect(pending?.clientOpId).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
		)
		expect(screen.getByText(new RegExp(pending!.clientOpId))).toBeInTheDocument()

		// Simulate browser close: dehydrate into encrypted IndexedDB and unmount
		const dehydrated = dehydrate(client, {
			shouldDehydrateQuery: persistedQueryCacheOptions.shouldDehydrateQuery,
			shouldDehydrateMutation: persistedQueryCacheOptions.shouldDehydrateMutation,
			serializeData: persistedQueryCacheOptions.serializeData,
		})
		await storage.setItem(PERSISTED_CACHE_KEY_PREFIX, JSON.stringify(dehydrated))
		unmount()

		// Simulate browser reopen while still offline
		const reopenedClient = new QueryClient({
			defaultOptions: {
				queries: { networkMode: "offlineFirst", staleTime: Infinity },
				mutations: { networkMode: "online" },
			},
		})
		registerOfflineMutationDefaults(reopenedClient)
		const rawRestored = await storage.getItem(PERSISTED_CACHE_KEY_PREFIX)
		expect(rawRestored).toBeTruthy()
		hydrate(reopenedClient, JSON.parse(rawRestored!), {
			defaultOptions: {
				deserializeData: deserializeQueryData,
			},
		})

		render(
			<QueryClientProvider client={reopenedClient}>
				<AssessmentView bookingItemId={44} canUseOffline />
			</QueryClientProvider>
		)

		expect(await screen.findByText(new RegExp(pending!.clientOpId))).toBeInTheDocument()
	})

	it("disables the assessment form with an explanatory message when offline without processing.offline:use", async () => {
		const client = new QueryClient({
			defaultOptions: {
				queries: { networkMode: "offlineFirst", staleTime: Infinity },
			},
		})
		client.setQueryData(processingKeys.item(44), cachedItem)

		render(
			<QueryClientProvider client={client}>
				<AssessmentView bookingItemId={44} canUseOffline={false} />
			</QueryClientProvider>
		)

		expect(await screen.findByText(/you are offline/i)).toBeInTheDocument()
		expect(screen.getAllByText(OFFLINE_PERMISSION_EXPLANATION).length).toBeGreaterThan(0)
		expect(screen.getByLabelText(/notes/i)).toBeDisabled()
		expect(screen.getByRole("button", { name: /save assessment offline/i })).toBeDisabled()
	})
})
