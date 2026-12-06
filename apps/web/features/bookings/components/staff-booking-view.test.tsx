import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { StaffBooking } from "@repo/contracts"

import { StaffBookingView } from "./staff-booking-view"

/**
 * RON-292 (R210): the "Mark as paid" override on the staff booking view, next
 * to reinstate and cancel-paid. The API (bookings.all:override, reason, 409 on
 * an already paid booking) is tested in the backend; this checks the dialog.
 */
const markPaid = vi.fn()
const lookupState: { data: StaffBooking | undefined } = { data: undefined }

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/features/bookings/api/staff-bookings.hooks", () => ({
	useStaffBookingLookupQuery: (referenceNumber: string | null) => ({
		data: referenceNumber ? lookupState.data : undefined,
		isPending: false,
		isError: false,
		isFetching: false,
		error: null,
		refetch: vi.fn(),
	}),
	useStaffRescheduleSlotsQuery: () => ({ data: [], isPending: false, isError: false }),
	useStaffRescheduleMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
	useReinstateBookingMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
	useOverrideCancelMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
	useMarkPaidMutation: () => ({ mutateAsync: markPaid, isPending: false }),
}))

function booking(status: StaffBooking["status"]): StaffBooking {
	return {
		id: 31,
		referenceNumber: "QSPS-261202-AB12CD",
		status,
		kind: "regular",
		clientName: "Juan Dela Cruz",
		clientEmail: "juan@example.test",
		clientMobile: null,
		totalCentavos: 150000,
		holdExpiresAt: null,
		cancelReason: null,
		cancelledAt: null,
		createdAt: new Date("2026-12-01T01:00:00.000Z"),
		items: [
			{
				id: 41,
				serviceId: 1,
				serviceName: "Yellow fever vaccination",
				locationId: 2,
				locationName: "BOQ Manila",
				status: "booked",
				feeCentavos: 150000,
				scheduleSlotId: 7,
				startsAt: new Date("2026-12-10T01:00:00.000Z"),
				endsAt: new Date("2026-12-10T02:00:00.000Z"),
				slotDisabled: false,
				rescheduleCount: 0,
			},
		],
	}
}

async function open(status: StaffBooking["status"], canOverride = true) {
	lookupState.data = booking(status)
	const user = userEvent.setup()
	render(<StaffBookingView canReschedule={false} canOverride={canOverride} />)
	await user.type(screen.getByLabelText("Reference Number"), "QSPS-261202-AB12CD")
	await user.click(screen.getByRole("button", { name: "Find booking" }))
	return user
}

describe("StaffBookingView mark-paid override (RON-292)", () => {
	beforeEach(() => {
		markPaid.mockReset()
		markPaid.mockResolvedValue(booking("paid"))
	})

	it("marks a booking awaiting payment as paid only after a reason is given", async () => {
		const user = await open("pending_payment")

		await user.click(screen.getByRole("button", { name: "Mark as paid" }))
		const confirm = screen.getAllByRole("button", { name: "Mark as paid" }).at(-1) as HTMLElement
		expect(confirm).toBeDisabled()

		await user.type(
			screen.getByLabelText("Reason (recorded in the audit log)"),
			"Paid at the Manila office"
		)
		expect(confirm).toBeEnabled()
		await user.click(confirm)

		expect(markPaid).toHaveBeenCalledWith(
			expect.objectContaining({
				bookingId: 31,
				reason: "Paid at the Manila office",
				idempotencyKey: expect.any(String),
			})
		)
	}, 15_000)

	it("does not offer mark-paid on a booking that is already paid", async () => {
		await open("paid")
		expect(screen.queryByRole("button", { name: "Mark as paid" })).not.toBeInTheDocument()
	})

	it("does not offer it without bookings.all:override", async () => {
		await open("pending_payment", false)
		expect(screen.queryByRole("button", { name: "Mark as paid" })).not.toBeInTheDocument()
		expect(screen.getByText(/cannot reinstate, cancel or mark bookings paid/)).toBeInTheDocument()
	})
})

describe("StaffBookingView Open in Processing", () => {
	async function find(canOpenProcessing: boolean) {
		lookupState.data = booking("pending_payment")
		const user = userEvent.setup()
		render(
			<StaffBookingView
				canReschedule={false}
				canOverride={false}
				canOpenProcessing={canOpenProcessing}
			/>
		)
		await user.type(screen.getByLabelText("Reference Number"), "QSPS-261202-AB12CD")
		await user.click(screen.getByRole("button", { name: "Find booking" }))
	}

	it("links each service to its processing item page, even before payment", async () => {
		await find(true)

		const link = screen.getByRole("link", { name: "Open Yellow fever vaccination in Processing" })
		expect(link).toHaveAttribute("href", "/processing/41")
		expect(link).toHaveTextContent("Open in Processing")
	})

	it("hides the link from staff who cannot open processing items", async () => {
		await find(false)

		expect(screen.queryByRole("link", { name: /in Processing/ })).not.toBeInTheDocument()
	})
})
