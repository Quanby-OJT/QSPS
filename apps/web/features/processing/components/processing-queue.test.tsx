import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type * as ProcessingHooks from "@/features/processing/api/processing.hooks"
import { CheckInPaymentRequiredError } from "@/features/processing/api/processing.hooks"

import { ProcessingQueue } from "./processing-queue"

/**
 * Check-in still refuses an unpaid Booking, but the refusal is shown
 * under the check-in box with the Booking's items, instead of only a toast.
 */
const checkIn = vi.fn()
const push = vi.fn()
const toastError = vi.fn()

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
vi.mock("@/core/hooks/use-hydrated", () => ({ useHydrated: () => true }))
vi.mock("@/services/tanstack-query/use-query-loading", () => ({
	useIsQueryLoading: () => () => false,
}))
vi.mock("@/features/pwa/lib/use-online-status", () => ({ useOnlineStatus: () => true }))
vi.mock("@/features/processing/components/offline-banner", () => ({ OfflineBanner: () => null }))
vi.mock("@/features/processing/components/pending-operations-panel", () => ({
	PendingOperationsPanel: () => null,
}))
vi.mock("@/features/processing/api/printouts.hooks", () => ({
	usePrintRequestForPaymentMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock("@/features/processing/api/processing.hooks", async importOriginal => {
	const actual = await importOriginal<typeof ProcessingHooks>()
	return {
		...actual,
		fetchProcessingItem: vi.fn(async (id: number) => ({
			bookingItemId: id,
			booking: { id: 31, status: "pending_payment" },
			formAnswers: { "Applicant type": "Foreign" },
		})),
		useCheckInMutation: () => ({ mutateAsync: checkIn, isPending: false }),
		useProcessingQueueQuery: () => ({
			data: {
				location: { id: 2, name: "BOQ Manila" },
				locations: [{ id: 2, name: "BOQ Manila" }],
				date: "2026-12-06",
				items: [],
			},
			error: null,
		}),
	}
})

const MESSAGE =
	"Payment required: booking QSPS-261202-AB12CD is not paid yet, so the client cannot be checked in."

function renderQueue() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<ProcessingQueue canPrint />
		</QueryClientProvider>
	)
}

async function submit(reference: string) {
	const user = userEvent.setup()
	renderQueue()
	await user.type(
		screen.getByLabelText("Scan the QR code or enter the Reference Number"),
		reference
	)
	await user.click(screen.getByRole("button", { name: "Check in" }))
	return user
}

describe("ProcessingQueue check-in of an unpaid booking", () => {
	beforeEach(() => {
		checkIn.mockReset()
		push.mockReset()
		toastError.mockReset()
	})

	it("shows the refusal inline with links to the booking's items and the Request for Payment", async () => {
		checkIn.mockRejectedValue(
			new CheckInPaymentRequiredError(409, MESSAGE, {
				reason: "payment_required",
				bookingId: 31,
				referenceNumber: "QSPS-261202-AB12CD",
				items: [
					{
						bookingItemId: 41,
						serviceName: "Physical Examination",
						locationName: "BOQ Manila",
						status: "booked",
					},
				],
			})
		)

		await submit("QSPS-261202-AB12CD")

		expect(checkIn).toHaveBeenCalledWith({ referenceNumber: "QSPS-261202-AB12CD", locationId: 2 })
		expect(await screen.findByRole("alert", { name: /is not paid/ })).toHaveTextContent(MESSAGE)
		expect(screen.getByRole("link", { name: "Open Physical Examination" })).toHaveAttribute(
			"href",
			"/processing/41"
		)
		expect(
			await screen.findByRole("button", { name: "Print Request for Payment" })
		).toBeInTheDocument()
		// Still refused: nothing was checked in and the screen stays put.
		expect(push).not.toHaveBeenCalled()
		expect(toastError).not.toHaveBeenCalled()
	})

	it("keeps other refusals as a toast", async () => {
		const { ApiError } = await import("@/core/lib/api-error")
		checkIn.mockRejectedValue(new ApiError(404, "No booking QSPS-261202-AB12CD at your location"))

		await submit("QSPS-261202-AB12CD")

		expect(toastError).toHaveBeenCalledWith("No booking QSPS-261202-AB12CD at your location")
		expect(screen.queryByRole("alert", { name: /is not paid/ })).not.toBeInTheDocument()
	})
})
