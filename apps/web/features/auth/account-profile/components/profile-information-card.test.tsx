import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ClientProfile } from "@repo/contracts"

import { ProfileInformationCard } from "./profile-information-card"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("sonner", () => ({ toast }))

const profile: ClientProfile = {
	name: "Juan Dela Cruz",
	email: "juan@example.com",
	mobile: "+639171234567",
	birthDate: "1995-06-15",
	nationality: "Filipino",
	gender: "Male",
	profileCompletedAt: new Date("2026-11-16T08:00:00Z"),
	isComplete: true,
	privacyConsentRequired: false,
}

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	})
}

const fetchMock = vi.fn<typeof fetch>()

function renderCard(canEdit = true) {
	const queryClient = new QueryClient({
		defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
	})
	return render(
		<QueryClientProvider client={queryClient}>
			<ProfileInformationCard canEdit={canEdit} />
		</QueryClientProvider>
	)
}

/** The body of the PUT /me/profile call, parsed. */
function savedBody(): Record<string, unknown> {
	const call = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")
	return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>
}

async function openEditor() {
	const user = userEvent.setup()
	await user.click(await screen.findByRole("button", { name: "Edit" }))
	return user
}

beforeEach(() => {
	fetchMock.mockReset()
	fetchMock.mockImplementation(async () => jsonResponse(profile))
	vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
	vi.unstubAllGlobals()
	vi.clearAllMocks()
})

describe("ProfileInformationCard (RON-295)", () => {
	it("shows the saved profile, with the email marked as unchangeable", async () => {
		renderCard()

		expect(await screen.findByText("Juan Dela Cruz")).toBeInTheDocument()
		expect(screen.getByText(/June 15, 1995|15 June 1995/)).toBeInTheDocument()
		expect(screen.getByText("Male")).toBeInTheDocument()
		expect(screen.getByText("Filipino")).toBeInTheDocument()
		expect(screen.getByText("juan@example.com")).toBeInTheDocument()
		expect(screen.getByText("Email can't be changed.")).toBeInTheDocument()
	})

	it("never lets the email be edited", async () => {
		renderCard()
		await openEditor()

		const email = screen.getByLabelText("Email")
		expect(email).toHaveValue("juan@example.com")
		expect(email).toBeDisabled()
		expect(email).toHaveAttribute("readonly")
	})

	it("keeps Save disabled until something changes", async () => {
		renderCard()
		const user = await openEditor()

		const save = screen.getByRole("button", { name: "Save changes" })
		expect(save).toBeDisabled()

		const name = screen.getByLabelText("Full name")
		await user.clear(name)
		await user.type(name, "Juana Dela Cruz")
		expect(save).toBeEnabled()

		// Back to the saved value: nothing to save again.
		await user.clear(name)
		await user.type(name, "Juan Dela Cruz")
		expect(save).toBeDisabled()
	})

	it("saves only the editable details, never the email or mobile, and confirms it", async () => {
		const updated = { ...profile, name: "Juana Dela Cruz", nationality: "Japanese" }
		fetchMock.mockImplementation(async (_url, init) =>
			jsonResponse(init?.method === "PUT" ? updated : profile)
		)
		renderCard()
		const user = await openEditor()

		const name = screen.getByLabelText("Full name")
		await user.clear(name)
		await user.type(name, "Juana Dela Cruz")
		await user.selectOptions(screen.getByLabelText("Nationality"), "Japanese")
		await user.click(screen.getByRole("button", { name: "Save changes" }))

		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Profile updated"))
		expect(savedBody()).toEqual({
			name: "Juana Dela Cruz",
			birthDate: "1995-06-15",
			nationality: "Japanese",
			gender: "Male",
		})
		// The sidebar reads the name from the server session.
		expect(router.refresh).toHaveBeenCalled()
		// Back to the read-only view, with the saved values.
		expect(await screen.findByText("Juana Dela Cruz")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull()
	})

	it("shows field errors and does not save an empty name", async () => {
		renderCard()
		const user = await openEditor()

		await user.clear(screen.getByLabelText("Full name"))
		await user.click(screen.getByLabelText("Birth date"))

		expect(await screen.findByText("Name is required")).toBeInTheDocument()
		await user.click(screen.getByRole("button", { name: "Save changes" }))
		expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false)
	})

	it("refuses a future birth date before it reaches the server", async () => {
		renderCard()
		const user = await openEditor()

		const birthDate = screen.getByLabelText("Birth date")
		await user.clear(birthDate)
		await user.type(birthDate, "2999-01-01")
		await user.click(screen.getByRole("button", { name: "Save changes" }))

		expect(await screen.findByText("Birth date can't be in the future")).toBeInTheDocument()
		expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false)
	})

	it("shows the server's field errors and an error toast when the save is refused", async () => {
		fetchMock.mockImplementation(async (_url, init) =>
			init?.method === "PUT"
				? jsonResponse(
						{
							code: "BAD_REQUEST",
							message: "Input validation failed",
							data: { issues: [{ path: ["nationality"], message: "Nationality is too long" }] },
						},
						400
					)
				: jsonResponse(profile)
		)
		renderCard()
		const user = await openEditor()

		await user.selectOptions(screen.getByLabelText("Nationality"), "Japanese")
		await user.click(screen.getByRole("button", { name: "Save changes" }))

		expect(await screen.findByText("Nationality is too long")).toBeInTheDocument()
		expect(toast.error).toHaveBeenCalledWith("Your profile was not saved", {
			description: "Nationality is too long",
		})
		// Still editing, so the user can correct it.
		expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument()
	})

	it("discards the edits on Cancel", async () => {
		renderCard()
		const user = await openEditor()

		const name = screen.getByLabelText("Full name")
		await user.clear(name)
		await user.type(name, "Someone Else")
		await user.click(screen.getByRole("button", { name: "Cancel" }))

		expect(screen.getByText("Juan Dela Cruz")).toBeInTheDocument()
		expect(screen.queryByText("Someone Else")).toBeNull()
		expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false)
	})

	it("is read-only for accounts that may not manage their profile", async () => {
		renderCard(false)

		expect(await screen.findByText("Juan Dela Cruz")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Edit" })).toBeNull()
		expect(screen.getByText(/contact your system administrator/i)).toBeInTheDocument()
	})
})
