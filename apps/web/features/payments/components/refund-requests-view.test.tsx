import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { RefundRequest } from "@repo/contracts"

import { RefundRequestsView } from "./refund-requests-view"

const mocks = vi.hoisted(() => ({
	file: vi.fn(),
	requests: [] as unknown[],
}))

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/features/payments/api/refund-requests.hooks", () => ({
	useRefundRequestsQuery: () => ({
		data: { requests: mocks.requests },
		isPending: false,
		isError: false,
		error: null,
	}),
	useFileRefundRequestMutation: () => ({ mutateAsync: mocks.file, isPending: false }),
	useDecideRefundRequestMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
	useSettleRefundRequestMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

const request: RefundRequest = {
	id: 5,
	kind: "refund",
	status: "requested",
	bookingId: 31,
	referenceNumber: "QSPS-261201-AB12CD",
	bookingStatus: "refund_requested",
	clientName: "Maya",
	clientEmail: "maya@example.test",
	paymentId: 9,
	amountCentavos: 151500,
	refundCentavos: 151500,
	filedByClient: false,
	includeConvenienceFee: true,
	fromPaymentException: false,
	reason: "Office closed that day",
	requestedByName: "Cashier",
	requestedByYou: false,
	createdAt: new Date("2026-12-01T01:00:00.000Z"),
	decidedByName: null,
	decidedAt: null,
	decisionNote: null,
	settlementReference: null,
	settledByName: null,
	settledAt: null,
}

describe("RefundRequestsView convenience fee choice (RON-300)", () => {
	beforeEach(() => {
		mocks.file.mockReset()
		mocks.file.mockResolvedValue({ id: 5, status: "requested", bookingStatus: "refund_requested" })
		mocks.requests = []
	})

	it("files a refund without the convenience fee by default", async () => {
		const user = userEvent.setup()
		render(<RefundRequestsView canRequest canApprove={false} />)

		expect(screen.getByLabelText("Include convenience fee")).not.toBeChecked()
		await user.type(screen.getByLabelText(/Reference Number/), "QSPS-261201-AB12CD")
		await user.type(screen.getByLabelText("Reason"), "Client asked")
		await user.click(screen.getByRole("button", { name: "File request" }))

		expect(mocks.file).toHaveBeenCalledWith(
			expect.objectContaining({ kind: "refund", includeConvenienceFee: false })
		)
	})

	it("sends the choice when ticked with a reason, and refuses it without one", async () => {
		const user = userEvent.setup()
		render(<RefundRequestsView canRequest canApprove={false} />)

		await user.type(screen.getByLabelText(/Reference Number/), "QSPS-261201-AB12CD")
		await user.click(screen.getByLabelText("Include convenience fee"))
		await user.click(screen.getByRole("button", { name: "File request" }))
		expect(mocks.file).not.toHaveBeenCalled()
		expect(screen.getByRole("alert")).toHaveTextContent(/convenience fee/)

		await user.type(screen.getByLabelText("Reason"), "Office closed that day")
		await user.click(screen.getByRole("button", { name: "File request" }))
		expect(mocks.file).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "refund",
				reason: "Office closed that day",
				includeConvenienceFee: true,
			})
		)
	})

	it("offers the choice for refunds only", async () => {
		const user = userEvent.setup()
		render(<RefundRequestsView canRequest canApprove={false} />)

		await user.click(screen.getByLabelText("Forfeit after a no-show"))
		expect(screen.queryByLabelText("Include convenience fee")).not.toBeInTheDocument()
	})

	it("shows a request that includes the convenience fee", () => {
		mocks.requests = [request]
		render(<RefundRequestsView canRequest={false} canApprove={false} />)

		expect(screen.getByText("incl. convenience fee")).toBeInTheDocument()
	})
})
