import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { FormErrorSummary, summarizeFieldErrors } from "./form-error-summary"

const LABELS = { email: "Email", password: "Password" }

describe("summarizeFieldErrors", () => {
	it("lists the first error of each field, in label order, from strings or issues", () => {
		const rows = summarizeFieldErrors(
			{ password: { errors: [{ message: "Too short" }] }, email: { errors: ["Enter an email"] } },
			LABELS
		)
		expect(rows).toEqual([
			{ id: "email", label: "Email", message: "Enter an email" },
			{ id: "password", label: "Password", message: "Too short" },
		])
	})

	it("skips fields without errors", () => {
		expect(summarizeFieldErrors({ email: { errors: [] } }, LABELS)).toEqual([])
	})
})

describe("FormErrorSummary", () => {
	const errors = [{ id: "email", label: "Email", message: "Enter an email" }]

	it("shows nothing before the first submit", () => {
		render(<FormErrorSummary attempts={0} errors={errors} />)
		expect(screen.queryByTestId("form-error-summary")).not.toBeInTheDocument()
	})

	it("takes focus after a failed submit and links each row to its field", async () => {
		render(
			<>
				<FormErrorSummary attempts={1} errors={errors} />
				<input id="email" aria-label="Email field" />
			</>
		)
		expect(screen.getByTestId("form-error-summary")).toHaveFocus()
		await userEvent.click(screen.getByRole("link", { name: "Email: Enter an email" }))
		expect(screen.getByLabelText("Email field")).toHaveFocus()
	})
})
