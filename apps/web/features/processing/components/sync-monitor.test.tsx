import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { SyncMonitorResponse } from "@repo/contracts"

import {
	useResolveSyncMutation,
	useSyncMonitorQuery,
} from "@/features/processing/api/sync-monitor.hooks"

import { SyncMonitor } from "./sync-monitor"

vi.mock("@/features/processing/api/sync-monitor.hooks", () => ({
	useResolveSyncMutation: vi.fn(),
	useSyncMonitorQuery: vi.fn(),
}))

describe("SyncMonitor (OFF-2)", () => {
	const mutate = vi.fn()
	const response: SyncMonitorResponse = {
		operations: [
			{
				clientOpId: "11111111-1111-4111-8111-111111111111",
				status: "conflict",
				conflictReason: "The selected slot is full",
				kind: "walk-in",
				capturedAt: "2026-12-01T01:00:00.000Z",
				dependsOn: [],
				targetId: 11,
				paymentId: null,
			},
		],
	}

	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(useSyncMonitorQuery).mockReturnValue({
			isPending: false,
			isError: false,
			data: response,
		} as ReturnType<typeof useSyncMonitorQuery>)
		vi.mocked(useResolveSyncMutation).mockReturnValue({
			mutate,
			isPending: false,
			isError: false,
		} as never)
	})

	it("retries with a replacement slot and an audited resolution reason", () => {
		render(<SyncMonitor />)

		fireEvent.change(screen.getByLabelText("Replacement schedule slot ID"), {
			target: { value: "12" },
		})
		fireEvent.change(screen.getByLabelText("Resolution reason"), {
			target: { value: "The user chose the next available slot" },
		})
		fireEvent.click(screen.getByRole("button", { name: "Retry with change" }))

		expect(mutate).toHaveBeenCalledWith({
			clientOpId: response.operations[0]?.clientOpId,
			action: "retry",
			reason: "The user chose the next available slot",
			retryChanges: { scheduleSlotId: 12 },
		})
	})

	it("requires a reason before allowing a conflict to be discarded", () => {
		render(<SyncMonitor />)
		const discard = screen.getByRole("button", { name: "Discard" })
		expect(discard).toBeDisabled()

		fireEvent.change(screen.getByLabelText("Resolution reason"), {
			target: { value: "No longer needed" },
		})
		fireEvent.click(discard)

		expect(mutate).toHaveBeenCalledWith({
			clientOpId: response.operations[0]?.clientOpId,
			action: "discard",
			reason: "No longer needed",
		})
	})

	it("retries an assessment with replacement notes rather than retargeting the item", () => {
		const operation: SyncMonitorResponse["operations"][number] = {
			...response.operations[0]!,
			kind: "assessment",
			targetId: 42,
		}
		vi.mocked(useSyncMonitorQuery).mockReturnValue({
			isPending: false,
			isError: false,
			data: { operations: [operation] },
		} as ReturnType<typeof useSyncMonitorQuery>)
		render(<SyncMonitor />)

		fireEvent.change(screen.getByLabelText("Replacement assessment note"), {
			target: { value: "Please review the updated result" },
		})
		fireEvent.change(screen.getByLabelText("Resolution reason"), {
			target: { value: "Corrected the assessment note" },
		})
		fireEvent.click(screen.getByRole("button", { name: "Retry with change" }))

		expect(mutate).toHaveBeenCalledWith({
			clientOpId: operation.clientOpId,
			action: "retry",
			reason: "Corrected the assessment note",
			retryChanges: { notes: "Please review the updated result" },
		})
	})

	it("retries a conflicted onsite payment unchanged and explains that discard retains the Payment", () => {
		const operation: SyncMonitorResponse["operations"][number] = {
			...response.operations[0]!,
			kind: "onsite-payment",
			targetId: 31,
			paymentId: 91,
		}
		vi.mocked(useSyncMonitorQuery).mockReturnValue({
			isPending: false,
			isError: false,
			data: { operations: [operation] },
		} as ReturnType<typeof useSyncMonitorQuery>)
		render(<SyncMonitor />)

		expect(screen.getByText(/does not delete or resolve the Payment/)).toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Open Payment Exceptions" })).toHaveAttribute(
			"href",
			"/payment-exceptions"
		)
		fireEvent.change(screen.getByLabelText("Resolution reason"), {
			target: { value: "Payment exception reviewed" },
		})
		fireEvent.click(screen.getByRole("button", { name: "Retry unchanged" }))

		expect(mutate).toHaveBeenCalledWith({
			clientOpId: operation.clientOpId,
			action: "retry",
			reason: "Payment exception reviewed",
			retrySameOperation: true,
		})
	})
})
