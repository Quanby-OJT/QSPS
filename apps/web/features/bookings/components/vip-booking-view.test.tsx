import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { VipOptions, VipSlots } from "@repo/contracts"

import { VipBookingView } from "./vip-booking-view"

/**
 * RON-302: the VIP page offers only the Locations and Services inside the
 * caller's Scope, and tells a choice outside the Scope apart from a day
 * without slots. The Scope itself is checked in the backend (vip.service.spec).
 */
const slotsState: { data: VipSlots | undefined } = { data: undefined }

const created = new Date("2026-01-01T00:00:00.000Z")
function location(id: number, name: string, serviceCategoryIds: number[] | null) {
	return {
		id,
		code: name.slice(0, 3).toUpperCase(),
		name,
		address: `${name} port`,
		region: "Region",
		isActive: true,
		cardOffsetXMm: 0,
		cardOffsetYMm: 0,
		createdAt: created,
		updatedAt: created,
		serviceCategoryIds,
	}
}
function service(id: number, serviceCategoryId: number, name: string) {
	return {
		id,
		serviceCategoryId,
		categoryCode: `C${serviceCategoryId}`,
		categoryName: `Category ${serviceCategoryId}`,
		code: `S${id}`,
		name,
		feeCentavos: 50_000,
		requiresApproval: false,
		documentType: "certificate" as const,
		autoIssue: false,
		isActive: true,
		createdAt: created,
		updatedAt: created,
	}
}

const OPTIONS: VipOptions = {
	locations: [location(3, "Bacolod", [9]), location(10, "Manila", [8])],
	services: [service(1, 8, "Vaccination"), service(2, 9, "Water Testing")],
}

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/core/hooks/use-hydrated", () => ({ useHydrated: () => true }))
vi.mock("@/features/bookings/api/vip.hooks", () => ({
	VIP_FORM_UPLOAD_PATH: "/vip/form-uploads",
	vipKeys: { all: ["vip"] },
	useVipClientLookupQuery: (query: string | null) => ({
		data: query
			? [
					{
						id: "client-1",
						name: "Juan Dela Cruz",
						email: "juan@example.test",
						mobile: null,
						birthDate: null,
					},
				]
			: undefined,
		isPending: query === null,
		isError: false,
		isFetching: false,
		error: null,
		refetch: vi.fn(),
	}),
	useVipOptionsQuery: () => ({
		data: OPTIONS,
		isPending: false,
		isError: false,
		error: null,
		refetch: vi.fn(),
	}),
	useVipSlotsQuery: () => ({
		data: slotsState.data,
		isPending: false,
		isError: false,
		error: null,
		refetch: vi.fn(),
	}),
	useVipFormQuery: () => ({ data: null, isPending: false }),
	useVipPoliciesQuery: () => ({ data: [], isPending: false, isSuccess: true, isError: false }),
	useCreateVipBookingMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

function renderView() {
	return render(
		<QueryClientProvider client={new QueryClient()}>
			<VipBookingView />
		</QueryClientProvider>
	)
}

async function chooseClient() {
	const user = userEvent.setup()
	renderView()
	await user.type(
		screen.getByLabelText("Client's email address or mobile number"),
		"juan@example.test"
	)
	await user.click(screen.getByRole("button", { name: "Find client" }))
	await user.click(screen.getByRole("button", { name: /Juan Dela Cruz/ }))
	return user
}

async function chooseAll(user: ReturnType<typeof userEvent.setup>) {
	await user.selectOptions(screen.getByLabelText("Location"), "10")
	await user.selectOptions(screen.getByLabelText("Service"), "1")
	await user.type(screen.getByLabelText("Date"), "2026-12-04")
}

describe("VipBookingView Scope (RON-302)", () => {
	beforeEach(() => {
		slotsState.data = undefined
	})

	it("offers only the in-scope Services at the chosen Location", async () => {
		const user = await chooseClient()

		const locationOptions = screen
			.getAllByRole("option")
			.filter(option => option.closest("select")?.id === "vip-location")
			.map(option => option.textContent)
		expect(locationOptions).toEqual(["Choose a location", "Bacolod", "Manila"])

		await user.selectOptions(screen.getByLabelText("Location"), "10")
		const serviceOptions = Array.from(
			(screen.getByLabelText("Service") as HTMLSelectElement).options
		).map(option => option.textContent)
		expect(serviceOptions).toEqual(["Choose a service", "Vaccination (₱500.00)"])
	})

	it("says when the choice is outside the caller's Scope", async () => {
		slotsState.data = { date: "2026-12-04", dailyLimit: 10, used: 0, slots: [], outsideScope: true }
		const user = await chooseClient()
		await chooseAll(user)

		expect(screen.getByText("This service or location is outside your scope.")).toBeInTheDocument()
		expect(screen.queryByText(/No slots for this service here on this date/)).toBeNull()
	})

	it("says when an in-scope day has no slots, pointing to Schedules", async () => {
		slotsState.data = {
			date: "2026-12-04",
			dailyLimit: 10,
			used: 0,
			slots: [],
			outsideScope: false,
		}
		const user = await chooseClient()
		await chooseAll(user)

		expect(screen.getByText(/No slots for this service here on this date/)).toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Schedules" })).toHaveAttribute("href", "/schedules")
		expect(screen.queryByText("This service or location is outside your scope.")).toBeNull()
	})
})
