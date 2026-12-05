import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DemoSmsInbox, formatPhilippineMobile, threadsOf } from "./demo-sms-inbox"

// RON-289 (TOR R066): the phone-style Demo SMS inbox.

function mount() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	render(
		<QueryClientProvider client={client}>
			<DemoSmsInbox />
		</QueryClientProvider>
	)
}

const message = (id: number, recipient: string, body: string) => ({
	id,
	recipient,
	sender: "BOQ",
	body,
	createdAt: new Date(Date.UTC(2026, 11, 5, id)),
	demo: true as const,
})

afterEach(() => vi.unstubAllGlobals())

describe("Demo SMS inbox", () => {
	it("shows each message from the sender mask, labelled Demo", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					sender: "BOQ",
					messages: [
						message(2, "+639171234567", "Booking confirmed. Reference: QSPS-1"),
						message(1, "+639171234567", "Your QSPS mobile verification code is 123456."),
					],
				})
			)
		)
		mount()
		expect(
			await screen.findByText("Booking confirmed. Reference: QSPS-1", { selector: "p" })
		).toBeTruthy()
		expect(
			screen.getByText("Your QSPS mobile verification code is 123456.", { selector: "p" })
		).toBeTruthy()
		expect(screen.getAllByText("Demo · not sent")).toHaveLength(2)
		expect(screen.getByText("0917 123 4567")).toBeTruthy()
	})

	it("says demo mode is off when the backend has no inbox (404)", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(null, { status: 404 }))
		)
		mount()
		expect(await screen.findByText(/Demo mode is off/)).toBeTruthy()
	})

	it("groups messages into one thread per number, newest first", () => {
		const threads = threadsOf([
			message(3, "+639170000001", "newest"),
			message(2, "+639170000002", "other"),
			message(1, "+639170000001", "older"),
		])
		expect(threads.map(thread => [thread.recipient, thread.last.body, thread.count])).toEqual([
			["+639170000001", "newest", 2],
			["+639170000002", "other", 1],
		])
		expect(formatPhilippineMobile("+639171234567")).toBe("0917 123 4567")
		expect(formatPhilippineMobile("+15551234567")).toBe("+15551234567")
	})
})
