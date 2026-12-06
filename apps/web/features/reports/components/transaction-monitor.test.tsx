import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TransactionMonitor } from "./transaction-monitor"

vi.mock("@/features/locations/api/locations.hooks", () => ({
	useLocationsQuery: () => ({ data: [] }),
}))
vi.mock("@/features/services/api/services.hooks", () => ({
	useServiceCategoriesQuery: () => ({ data: [] }),
}))

function row(overrides: Record<string, unknown>) {
	return {
		bookingId: 1,
		referenceNumber: "QSPS-261206-AAAAAA",
		clientName: "Paula Navarro",
		clientEmail: "paula@example.test",
		status: "paid",
		kind: "regular",
		source: "qsps",
		totalCentavos: 150000,
		createdAt: "2026-12-05T01:00:00.000Z",
		serviceCount: 1,
		latestPaymentStatus: "succeeded",
		latestChannel: "fake",
		latestReceiptNumber: null,
		latestTransactionNumber: null,
		latestIsSimulated: false,
		lastAction: "Certificate issued",
		lastActionCode: "document.issue",
		lastActivityAt: "2026-12-06T02:30:00.000Z",
		lastActor: "Carlo Reyes",
		lastActorRole: "Processing Officer",
		...overrides,
	}
}

const list = {
	page: 1,
	pageSize: 25,
	total: 2,
	rows: [
		row({}),
		row({
			bookingId: 2,
			referenceNumber: "QSPS-261206-BBBBBB",
			lastAction: "Paid",
			lastActionCode: "payment.succeeded",
			lastActivityAt: "2026-12-06T16:05:00.000Z",
			lastActor: "System",
			lastActorRole: null,
		}),
	],
}

const detail = {
	booking: {
		id: 1,
		referenceNumber: "QSPS-261206-AAAAAA",
		clientName: "Paula Navarro",
		clientEmail: "paula@example.test",
		status: "paid",
		kind: "regular",
		source: "qsps",
		totalCentavos: 150000,
		createdAt: "2026-12-05T01:00:00.000Z",
		updatedAt: "2026-12-06T02:30:00.000Z",
	},
	items: [],
	payments: [],
	documents: [],
	timeline: [
		{
			id: 9,
			domain: "documents",
			action: "document.issue",
			actionLabel: "Certificate issued",
			outcome: "success",
			actorId: "u1",
			actorName: "Carlo Reyes",
			actorEmail: "carlo@example.test",
			actorRole: "Processing Officer",
			targetType: "document",
			targetId: "5",
			oldValue: null,
			newValue: null,
			reason: null,
			createdAt: "2026-12-06T02:30:00.000Z",
		},
	],
}

function renderMonitor() {
	const fetchMock = vi.fn(async (url: string) =>
		Response.json(/\/reports\/transactions\/\d+$/.test(url) ? detail : list)
	)
	vi.stubGlobal("fetch", fetchMock)
	render(
		<QueryClientProvider client={new QueryClient()}>
			<TransactionMonitor />
		</QueryClientProvider>
	)
	return fetchMock
}

// jsdom has no layout: opening a detail scrolls it into view.
Element.prototype.scrollIntoView = vi.fn()

afterEach(() => vi.unstubAllGlobals())

describe("Transaction monitor list (RON-301)", () => {
	it("shows each Booking's last action, who did it and when, in Asia/Manila", async () => {
		renderMonitor()

		const table = await screen.findByRole("table")
		const headers = within(table)
			.getAllByRole("columnheader")
			.map(header => header.textContent)
		expect(headers).toEqual(expect.arrayContaining(["Last action", "By"]))

		const actionColumn = headers.indexOf("Last action")
		const byColumn = headers.indexOf("By")
		const cells = (reference: string) =>
			within(within(table).getByText(reference).closest("tr")!).getAllByRole("cell")

		const first = cells("QSPS-261206-AAAAAA")
		expect(first[actionColumn]).toHaveTextContent("Certificate issued")
		// 02:30 UTC is 10:30 in Manila.
		expect(first[actionColumn]).toHaveTextContent(/Dec 6, 2026.*10:30/)
		expect(first[byColumn]).toHaveTextContent("Carlo Reyes")
		expect(first[byColumn]).toHaveTextContent("Processing Officer")

		// A gateway confirmation has no user: "System". 16:05 UTC is the next Manila day.
		const second = cells("QSPS-261206-BBBBBB")
		expect(second[actionColumn]).toHaveTextContent("Paid")
		expect(second[actionColumn]).toHaveTextContent(/Dec 7, 2026.*12:05/)
		expect(second[byColumn]).toHaveTextContent(/^System$/)
		for (const cell of [...first, ...second].slice(0, -1)) {
			expect(cell.textContent?.trim()).not.toBe("")
		}
	})

	it("labels the detail timeline entry the same way as the list", async () => {
		renderMonitor()

		const first = (await screen.findByText("QSPS-261206-AAAAAA")).closest("tr")!
		fireEvent.click(within(first).getByRole("button", { name: "View" }))

		const timeline = (await screen.findByText("Audit timeline")).closest("section")!
		expect(await within(timeline).findByText("Certificate issued")).toBeInTheDocument()
		expect(within(timeline).getByText(/Carlo Reyes/)).toBeInTheDocument()
	})
})
