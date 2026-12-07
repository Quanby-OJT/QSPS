import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { PublicHeader } from "@/core/components/public-header"
import { PublicShell } from "@/core/components/public-shell"
import { SiteFooter } from "@/core/components/site-footer"

vi.mock("@/env", () => ({ env: { NEXT_PUBLIC_BOQ_WEBSITE_URL: "https://boq.example" } }))
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }))

describe("public frame", () => {
	it("header shows Sign in and Book now when signed out, as 44 px buttons", () => {
		render(<PublicHeader />)
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login")
		const book = screen.getByRole("link", { name: "Book now" })
		expect(book).toHaveAttribute("href", "/register")
		expect(book.className).toContain("h-12")
		expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument()
	})

	it("header shows Dashboard when signed in", () => {
		render(<PublicHeader isLoggedIn />)
		expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard")
		expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument()
	})

	it("footer links to the public pages", () => {
		render(<SiteFooter />)
		for (const [name, href] of [
			["Verify a document", "/verify"],
			["Help", "/help"],
			["Terms and policies", "/terms"],
			["Privacy Notice", "/privacy"],
		]) {
			expect(screen.getByRole("link", { name })).toHaveAttribute("href", href)
		}
	})

	it("shell wraps a page in the header and footer", () => {
		render(
			<PublicShell>
				<h1>Help</h1>
			</PublicShell>
		)
		expect(screen.getByRole("banner")).toBeInTheDocument()
		expect(screen.getByRole("contentinfo")).toBeInTheDocument()
		expect(screen.getByRole("heading", { name: "Help" })).toBeInTheDocument()
	})
})
