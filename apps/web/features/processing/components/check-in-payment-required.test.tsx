import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { CheckInPaymentRequiredData } from "@repo/contracts"

import {
	CheckInPaymentRequired,
	CheckInPaymentRequiredView,
	type CheckInPaymentRequiredViewProps,
} from "./check-in-payment-required"

/**
 * A check-in refused because the Booking is not paid lists the
 * Booking's items in the caller's Scope, links each to its processing page,
 * and offers the Request for Payment for a Physical Examination item.
 */
const fetchProcessingItem = vi.fn()
const printRequest = vi.fn()

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/features/processing/api/processing.hooks", () => ({
	fetchProcessingItem: (id: number) => fetchProcessingItem(id),
	processingKeys: { item: (id: number) => ["processing", "item", id] },
}))
vi.mock("@/features/processing/api/printouts.hooks", () => ({
	usePrintRequestForPaymentMutation: () => ({ mutateAsync: printRequest, isPending: false }),
}))

const MESSAGE =
	"Payment required: booking QSPS-261202-AB12CD is not paid yet, so the client cannot be checked in."

const details: CheckInPaymentRequiredData = {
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
		{
			bookingItemId: 42,
			serviceName: "Yellow fever vaccination",
			locationName: "BOQ Manila",
			status: "booked",
		},
	],
}

function viewProps(
	overrides: Partial<CheckInPaymentRequiredViewProps> = {}
): CheckInPaymentRequiredViewProps {
	return {
		message: MESSAGE,
		referenceNumber: details.referenceNumber,
		items: details.items,
		requestForPaymentItemIds: new Set([41]),
		printingRequest: false,
		onPrintRequest: vi.fn(),
		onDismiss: vi.fn(),
		...overrides,
	}
}

describe("CheckInPaymentRequiredView", () => {
	it("keeps the refusal and links every listed item to its processing page", () => {
		render(<CheckInPaymentRequiredView {...viewProps()} />)

		expect(screen.getByRole("alert")).toHaveTextContent(MESSAGE)
		expect(screen.getByRole("link", { name: "Open Physical Examination" })).toHaveAttribute(
			"href",
			"/processing/41"
		)
		expect(screen.getByRole("link", { name: "Open Yellow fever vaccination" })).toHaveAttribute(
			"href",
			"/processing/42"
		)
	})

	it("offers the Request for Payment only on the eligible item", async () => {
		const user = userEvent.setup()
		const onPrintRequest = vi.fn()
		render(<CheckInPaymentRequiredView {...viewProps({ onPrintRequest })} />)

		const buttons = screen.getAllByRole("button", { name: "Print Request for Payment" })
		expect(buttons).toHaveLength(1)
		await user.click(buttons[0] as HTMLElement)
		expect(onPrintRequest).toHaveBeenCalledTimes(1)
	})

	it("shows no print button when no item is eligible", () => {
		render(<CheckInPaymentRequiredView {...viewProps({ requestForPaymentItemIds: new Set() })} />)

		expect(
			screen.queryByRole("button", { name: "Print Request for Payment" })
		).not.toBeInTheDocument()
	})

	it("says so when none of the booking's items are in the caller's scope", () => {
		render(<CheckInPaymentRequiredView {...viewProps({ items: [] })} />)

		expect(
			screen.getByText(/None of this booking's services are in your scope/)
		).toBeInTheDocument()
		expect(screen.queryByRole("link")).not.toBeInTheDocument()
	})
})

function processingItem(
	bookingItemId: number,
	bookingStatus: string,
	formAnswers: Record<string, unknown>
) {
	return { bookingItemId, booking: { id: 31, status: bookingStatus }, formAnswers }
}

function renderContainer(canPrint: boolean) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<CheckInPaymentRequired
				message={MESSAGE}
				details={details}
				canPrint={canPrint}
				onDismiss={vi.fn()}
			/>
		</QueryClientProvider>
	)
}

describe("CheckInPaymentRequired", () => {
	beforeEach(() => {
		fetchProcessingItem.mockReset()
		printRequest.mockReset()
		printRequest.mockResolvedValue(undefined)
		fetchProcessingItem.mockImplementation(async (id: number) =>
			id === 41
				? processingItem(41, "pending_payment", { "Applicant type": "Local" })
				: processingItem(42, "pending_payment", {})
		)
	})

	it("prints the Booking's Request for Payment from the Physical Examination item", async () => {
		const user = userEvent.setup()
		const open = vi.spyOn(window, "open").mockReturnValue(null)
		renderContainer(true)

		const button = await screen.findByRole("button", { name: "Print Request for Payment" })
		expect(screen.getAllByRole("button", { name: "Print Request for Payment" })).toHaveLength(1)
		await user.click(button)

		expect(printRequest).toHaveBeenCalledWith({ bookingId: 31, target: null })
		open.mockRestore()
	})

	it("hides the Request for Payment without the print permission", async () => {
		renderContainer(false)

		expect(await screen.findByRole("link", { name: "Open Physical Examination" })).toBeVisible()
		expect(
			screen.queryByRole("button", { name: "Print Request for Payment" })
		).not.toBeInTheDocument()
		expect(fetchProcessingItem).not.toHaveBeenCalled()
	})

	it("hides the Request for Payment once the booking is no longer awaiting payment", async () => {
		fetchProcessingItem.mockImplementation(async (id: number) =>
			processingItem(id, "paid", { "Applicant type": "Local" })
		)
		renderContainer(true)

		await vi.waitFor(() => expect(fetchProcessingItem).toHaveBeenCalledTimes(2))
		expect(
			screen.queryByRole("button", { name: "Print Request for Payment" })
		).not.toBeInTheDocument()
	})
})
