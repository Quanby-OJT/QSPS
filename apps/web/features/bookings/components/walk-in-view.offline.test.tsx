import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { WalkInSlots } from "@repo/contracts"

import { writeCacheIdentity } from "@/services/tanstack-query/cache-persistence"
import { walkInKeys } from "@/features/bookings/api/walk-in.hooks"
import {
	listPendingOfflineOperations,
	registerOfflineMutationDefaults,
} from "@/features/processing/api/offline-mutations"
import { OFFLINE_PERMISSION_EXPLANATION } from "@/features/processing/components/offline-banner"

import { WalkInView } from "./walk-in-view"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const cachedServices = [
	{
		id: 5,
		name: "Yellow Fever Vaccination",
		categoryId: 1,
		categoryName: "Vaccination",
		feeCentavos: 150000,
		description: null,
		requiresApproval: false,
		documentType: "icv",
		autoIssue: true,
		isActive: true,
	},
]

const cachedSlots: WalkInSlots = {
	location: { id: 1, name: "BOQ Main Manila" },
	date: "2026-12-01",
	slots: [
		{
			id: 77,
			startsAt: new Date("2026-12-01T01:00:00.000Z"),
			endsAt: new Date("2026-12-01T02:00:00.000Z"),
			capacity: 10,
			bookedCount: 2,
			remaining: 8,
			inProgress: false,
		},
	],
}

function setOnLine(value: boolean) {
	vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value)
}

function buildSeededClient() {
	const client = new QueryClient({
		defaultOptions: {
			queries: { networkMode: "offlineFirst", staleTime: Infinity, retry: false },
			mutations: { networkMode: "online", retry: false },
		},
	})
	registerOfflineMutationDefaults(client)
	client.setQueryData(["services", "available"], cachedServices)
	client.setQueryData(walkInKeys.slots(5), cachedSlots)
	client.setQueryData(walkInKeys.form(5), null)
	client.setQueryData(walkInKeys.policies(5), [])
	return client
}

beforeEach(() => {
	window.localStorage.clear()
	vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", undefined)
	setOnLine(false)
	window.dispatchEvent(new Event("offline"))
	writeCacheIdentity("officer-1")
})

afterEach(() => {
	setOnLine(true)
	window.dispatchEvent(new Event("online"))
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

describe("WalkInView offline mode (OFF-1)", () => {
	it("allows permitted staff to encode a walk-in offline and queues it with a client operation ID", async () => {
		const user = userEvent.setup()
		const client = buildSeededClient()

		render(
			<QueryClientProvider client={client}>
				<WalkInView canUseOffline />
			</QueryClientProvider>
		)

		expect(await screen.findByText(/you are offline/i)).toBeInTheDocument()

		await user.click(screen.getByRole("button", { name: /new offline client/i }))
		await user.type(screen.getByLabelText(/full name/i), "Maria Santos")
		await user.type(screen.getByLabelText(/^mobile number$/i), "09171234567")
		await user.type(screen.getByLabelText(/birth date/i), "1990-02-01")
		await user.selectOptions(screen.getByLabelText(/nationality/i), "Filipino")
		await user.selectOptions(screen.getByLabelText(/^gender/i), "Female")
		await user.click(screen.getByLabelText(/client accepted the privacy notice/i))
		await user.click(screen.getByRole("button", { name: /create account and continue/i }))

		await user.click(await screen.findByRole("button", { name: /yellow fever vaccination/i }))
		await user.click(await screen.findByRole("button", { name: /9:00 AM/i }))
		await user.click(screen.getByRole("button", { name: /continue/i }))
		await user.click(await screen.findByRole("button", { name: /save walk-in offline/i }))

		await waitFor(() => expect(listPendingOfflineOperations(client)).toHaveLength(1))
		const [pending] = listPendingOfflineOperations(client)
		expect(pending?.clientOpId).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
		)
		expect(screen.getByText(/saved offline\. queued on this device\./i)).toBeInTheDocument()
		expect(screen.getAllByText(new RegExp(pending!.clientOpId)).length).toBeGreaterThan(0)
	}, 15_000)

	it("disables walk-in encoding with an explanatory message when offline without processing.offline:use", async () => {
		const client = buildSeededClient()

		render(
			<QueryClientProvider client={client}>
				<WalkInView canUseOffline={false} />
			</QueryClientProvider>
		)

		expect(await screen.findByText(/you are offline/i)).toBeInTheDocument()
		expect(screen.getAllByText(OFFLINE_PERMISSION_EXPLANATION).length).toBeGreaterThan(0)
		expect(screen.getByLabelText(/client's email address or mobile number/i)).toBeDisabled()
		expect(screen.getByRole("button", { name: /find client/i })).toBeDisabled()
	})
})
