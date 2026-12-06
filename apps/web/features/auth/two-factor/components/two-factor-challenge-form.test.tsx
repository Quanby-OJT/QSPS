import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { TwoFactorChallengeForm } from "./two-factor-challenge-form"

const demoMode = vi.hoisted(() => ({ value: false }))

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

vi.mock("@/features/demo/api/demo-mode.hooks", () => ({
	useDemoModeQuery: () => ({ data: { demoMode: demoMode.value, demoBannerText: null } }),
}))

vi.mock("@/services/better-auth/auth-client", () => ({
	authClient: {
		twoFactor: {
			sendOtp: vi.fn(),
			verifyOtp: vi.fn(),
			verifyTotp: vi.fn(),
			verifyBackupCode: vi.fn(),
		},
	},
}))

function renderForm() {
	const queryClient = new QueryClient({
		defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
	})
	return render(
		<QueryClientProvider client={queryClient}>
			<TwoFactorChallengeForm />
		</QueryClientProvider>
	)
}

async function openEmailSmsTab() {
	await userEvent.setup().click(screen.getByRole("radio", { name: /email \/ sms code/i }))
}

beforeEach(() => {
	demoMode.value = false
})

describe("TwoFactorChallengeForm demo code hint", () => {
	it("shows the fixed demo code under the Email / SMS tab in demo mode", async () => {
		demoMode.value = true
		renderForm()
		expect(screen.queryByTestId("two-factor-demo-code")).toBeNull()

		await openEmailSmsTab()

		expect(screen.getByTestId("two-factor-demo-code")).toHaveTextContent(
			"Demo mode: the code is 123456"
		)
	})

	it("shows no hint when demo mode is off", async () => {
		renderForm()
		await openEmailSmsTab()

		expect(screen.queryByTestId("two-factor-demo-code")).toBeNull()
	})
})
