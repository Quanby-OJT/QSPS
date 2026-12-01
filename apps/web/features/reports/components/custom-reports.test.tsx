import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CustomReports } from "./custom-reports"

function mount() {
	const client = new QueryClient()
	render(
		<QueryClientProvider client={client}>
			<CustomReports />
		</QueryClientProvider>
	)
}

afterEach(() => vi.unstubAllGlobals())

describe("custom report builder", () => {
	it("previews grouping and saves a role-shared definition", async () => {
		const fetchReport = vi.fn(async (url: string, init?: RequestInit) => {
			const path = new URL(url).pathname
			if (path.endsWith("/catalog")) {
				return Response.json({
					categories: [{ id: 10, name: "Physical examination" }],
					roles: [{ id: 70, name: "Reporting staff" }],
				})
			}
			if (path.endsWith("/fields")) {
				return Response.json([
					{ key: "location", label: "Location", source: "Booking", kind: "text", groupable: true },
					{
						key: "itemFee",
						label: "Service fee",
						source: "Booking",
						kind: "number",
						groupable: true,
					},
				])
			}
			if (path.endsWith("/preview")) {
				return Response.json({
					columns: ["Location", "Booking items"],
					rows: [["Bacolod", 2]],
					page: 1,
					pageSize: 50,
					hasMore: false,
				})
			}
			if (init?.method === "POST") return Response.json({ id: 5 })
			return Response.json([])
		})
		vi.stubGlobal("fetch", fetchReport)
		mount()

		fireEvent.change(await screen.findByLabelText("Service category"), { target: { value: "10" } })
		fireEvent.change(screen.getByLabelText("Start date (Manila)"), {
			target: { value: "2026-11-24" },
		})
		fireEvent.change(screen.getByLabelText("End date (Manila)"), {
			target: { value: "2026-11-25" },
		})
		fireEvent.click(await screen.findByRole("checkbox", { name: "Location" }))
		fireEvent.change(screen.getByLabelText("Group by"), { target: { value: "location" } })
		fireEvent.click(screen.getByRole("checkbox", { name: "Count booking items" }))
		fireEvent.click(screen.getByRole("button", { name: "Preview report" }))

		expect(await screen.findByRole("cell", { name: "Bacolod" })).toBeInTheDocument()
		expect(fetchReport).toHaveBeenCalledWith(
			expect.stringMatching(/\/preview$/),
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({
					dateFrom: "2026-11-24",
					dateTo: "2026-11-25",
					categoryId: 10,
					definition: {
						columns: ["location"],
						filters: [],
						groupBy: ["location"],
						measures: [{ operation: "count" }],
					},
					page: 1,
				}),
			})
		)

		fireEvent.change(screen.getByLabelText("Report name"), {
			target: { value: "Counts by location" },
		})
		fireEvent.change(screen.getByLabelText("Share with role"), { target: { value: "70" } })
		fireEvent.click(screen.getByRole("button", { name: "Save definition" }))
		await waitFor(() =>
			expect(fetchReport).toHaveBeenCalledWith(
				expect.stringMatching(/\/custom$/),
				expect.objectContaining({
					method: "POST",
					body: expect.stringContaining('"sharedRoleId":70'),
				})
			)
		)
		expect(await screen.findByText("Report definition saved.")).toBeInTheDocument()
	})

	it("stops after one permission denial without fetching the saved list", async () => {
		const fetchReport = vi.fn(async () => new Response(null, { status: 403 }))
		vi.stubGlobal("fetch", fetchReport)
		mount()

		expect(await screen.findByText("You do not have access to custom reports")).toBeInTheDocument()
		expect(fetchReport).toHaveBeenCalledTimes(1)
		expect(screen.queryByRole("heading", { name: "Report builder" })).toBeNull()
	})
})
