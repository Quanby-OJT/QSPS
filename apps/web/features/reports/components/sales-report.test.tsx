import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { SalesReport as Report } from "@repo/contracts"

import { SalesReport } from "./sales-report"

vi.mock("@/features/locations/api/locations.hooks", () => ({
	useLocationsQuery: () => ({ data: [{ id: 10, name: "Bacolod" }] }),
}))
vi.mock("@/features/services/api/services.hooks", () => ({
	useServiceCategoriesQuery: () => ({ data: [] }),
}))

const result: Report = {
	collections: [],
	adjustments: [],
	pageSize: 50,
	collected: { count: 1, feeCentavos: 2000, convenienceFeeCentavos: 100, totalCentavos: 2100 },
	net: { count: 1, feeCentavos: 2000, convenienceFeeCentavos: 100, totalCentavos: 2100 },
	channelSubtotals: [],
	refunds: { count: 0, feeCentavos: 0, convenienceFeeCentavos: 0, totalCentavos: 0 },
	forfeitures: { count: 0, feeCentavos: 0, convenienceFeeCentavos: 0, totalCentavos: 0 },
}

function renderReport() {
	const client = new QueryClient()
	render(
		<QueryClientProvider client={client}>
			<SalesReport />
		</QueryClientProvider>
	)
	fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-11-01" } })
	fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-11-30" } })
}

afterEach(() => vi.unstubAllGlobals())

describe("Sales and collections screen", () => {
	it("uses applied filters for all exports even when a draft filter changes", async () => {
		const fetchReport = vi.fn(async () => Response.json(result))
		vi.stubGlobal("fetch", fetchReport)
		renderReport()
		fireEvent.change(screen.getByLabelText("Location"), { target: { value: "10" } })
		fireEvent.change(screen.getByLabelText("Cashier name"), { target: { value: "Cashier A" } })
		fireEvent.click(screen.getByRole("button", { name: "Run report" }))

		expect(await screen.findByText("Total collected")).toBeInTheDocument()
		expect(fetchReport).toHaveBeenCalledWith(
			expect.stringContaining("locationId=10&cashier=Cashier+A"),
			expect.objectContaining({ credentials: "include", cache: "no-store" })
		)
		fireEvent.change(screen.getByLabelText("Cashier name"), { target: { value: "Cashier B" } })
		for (const [label, format] of [
			["CSV", "csv"],
			["Excel", "xlsx"],
			["PDF", "pdf"],
		]) {
			const href = screen.getByText(`Export ${label}`).closest("a")?.href ?? ""
			const url = new URL(href)
			expect(url.pathname).toBe("/v1/reports/sales/export")
			expect(Object.fromEntries(url.searchParams)).toEqual({
				dateFrom: "2026-11-01",
				dateTo: "2026-11-30",
				locationId: "10",
				cashier: "Cashier A",
				format,
			})
		}
	})

	it("shows an access-denied state and never retries a 403", async () => {
		const fetchReport = vi.fn(async () => new Response(null, { status: 403 }))
		vi.stubGlobal("fetch", fetchReport)
		renderReport()
		fireEvent.click(screen.getByRole("button", { name: "Run report" }))
		expect(await screen.findByText("You do not have access to sales reports")).toBeInTheDocument()
		expect(screen.queryByText("Export CSV")).toBeNull()
		expect(fetchReport).toHaveBeenCalledTimes(1)
	})
})
