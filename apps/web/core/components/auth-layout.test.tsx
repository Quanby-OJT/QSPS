import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import AuthLayout from "@/app/(auth)/layout"

vi.mock("@/env", () => ({ env: { NEXT_PUBLIC_BOQ_WEBSITE_URL: "https://boq.example" } }))

describe("AuthLayout", () => {
	it("wraps the form with the BOQ seal, a home link and the shared footer", () => {
		render(
			<AuthLayout>
				<h1>Sign in</h1>
			</AuthLayout>
		)
		expect(screen.getByRole("link", { name: "Bureau of Quarantine home" })).toHaveAttribute(
			"href",
			"/"
		)
		expect(screen.getByRole("main")).toContainElement(
			screen.getByRole("heading", { name: "Sign in" })
		)
		expect(screen.getByRole("link", { name: "Privacy Notice" })).toHaveAttribute("href", "/privacy")
	})
})
