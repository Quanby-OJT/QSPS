import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { writeCacheIdentity } from "@/services/tanstack-query/cache-persistence"

import { CashierView } from "./cashier-view"

const mocks = vi.hoisted(() => ({
	capture: vi.fn(),
}))

vi.mock("@/features/payments/api/cashier.hooks", () => ({
	cashierReceiptUrl: vi.fn(),
	useCashierSearchQuery: () => ({ data: undefined, isFetching: false, isError: false }),
	useCashierTodayQueueQuery: () => ({
		data: {
			businessDate: "2026-11-25",
			bookings: [
				{
					bookingId: 31,
					referenceNumber: "QSPS-261124-AB12CD",
					status: "pending_payment",
					items: [
						{
							serviceName: "Yellow fever vaccination",
							locationName: "Bacolod",
							startsAt: new Date("2026-11-25T01:00:00.000Z"),
							endsAt: new Date("2026-11-25T02:00:00.000Z"),
							feeCentavos: 150000,
						},
					],
					totalCentavos: 150000,
				},
			],
		},
		isError: false,
	}),
	useCurrentCashierSessionQuery: () => ({
		data: {
			session: { id: 71, openedAt: new Date("2026-11-25T00:00:00.000Z"), closedAt: null },
			latestSession: { id: 71, openedAt: new Date("2026-11-25T00:00:00.000Z"), closedAt: null },
		},
		isError: false,
	}),
	useCashierSessionSummaryQuery: () => ({
		data: {
			sessionId: 71,
			provisionalTotalCentavos: 0,
			confirmedCount: 0,
			pendingCount: 0,
			conflictCount: 0,
		},
	}),
	useOpenCashierSessionMutation: () => ({ mutate: vi.fn(), isPending: false }),
	useCloseCashierSessionMutation: () => ({ mutate: vi.fn(), isPending: false }),
	useCollectOnsiteMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
	useOfflineOnsitePaymentMutation: () => ({ mutate: mocks.capture, isPending: false }),
}))

vi.mock("@/features/pwa/lib/use-online-status", () => ({
	useOnlineStatus: () => false,
}))

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

describe("CashierView offline capture (OFF-3)", () => {
	beforeEach(() => {
		mocks.capture.mockReset()
		window.localStorage.clear()
		writeCacheIdentity("cashier-1")
		vi.stubGlobal("crypto", { randomUUID: () => "11111111-1111-4111-8111-111111111111" })
	})

	afterEach(() => {
		vi.unstubAllGlobals()
	})

	it("queues cash against today's cached booking and shows a printable provisional acknowledgement", async () => {
		const user = userEvent.setup()
		const client = new QueryClient()

		render(
			<QueryClientProvider client={client}>
				<CashierView />
			</QueryClientProvider>
		)

		await user.click(screen.getByRole("button", { name: /record offline cash/i }))
		await user.click(screen.getByRole("button", { name: /queue offline payment/i }))

		expect(mocks.capture).toHaveBeenCalledWith(
			expect.objectContaining({
				cashierSessionId: 71,
				bookingId: 31,
				referenceNumber: "QSPS-261124-AB12CD",
				tenderType: "cash",
				amountDueCentavos: 150000,
				amountReceivedCentavos: 150000,
				op: expect.objectContaining({
					clientOpId: "11111111-1111-4111-8111-111111111111",
				}),
				__identity: expect.any(String),
			}),
			expect.any(Object)
		)
		expect(await screen.findByText(/not an official receipt/i)).toBeInTheDocument()
		expect(screen.getByText(/provisional number:/i)).toHaveTextContent(
			"11111111-1111-4111-8111-111111111111"
		)
		expect(screen.getByRole("button", { name: /print temporary slip/i })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: /payment queued for sync/i })).toBeDisabled()
		expect(
			screen.getByText(/service must not proceed until the payment is confirmed online/i)
		).toBeInTheDocument()
	})
})
