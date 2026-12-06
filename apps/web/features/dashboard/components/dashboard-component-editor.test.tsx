import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { DashboardComponentEditor } from "./dashboard-component-editor"

describe("DashboardComponentEditor", () => {
	it("appends a component and preserves the existing order", () => {
		const onChange = vi.fn()
		render(
			<DashboardComponentEditor components={["collections", "applicants"]} onChange={onChange} />
		)

		fireEvent.click(screen.getByRole("button", { name: "Add Slot utilization" }))

		expect(onChange).toHaveBeenCalledWith(["collections", "applicants", "slot-utilisation"])
	})

	it("moves components and disables movement past the ends", () => {
		const onChange = vi.fn()
		render(
			<DashboardComponentEditor components={["applicants", "collections"]} onChange={onChange} />
		)

		expect(screen.getByRole("button", { name: "Move Applicants up" })).toBeDisabled()
		expect(screen.getByRole("button", { name: "Move Collections down" })).toBeDisabled()
		fireEvent.click(screen.getByRole("button", { name: "Move Collections up" }))

		expect(onChange).toHaveBeenCalledWith(["collections", "applicants"])
	})

	it("allows removing the last component", () => {
		const onChange = vi.fn()
		render(<DashboardComponentEditor components={["applicants"]} onChange={onChange} />)

		fireEvent.click(screen.getByRole("button", { name: "Remove Applicants" }))

		expect(onChange).toHaveBeenCalledWith([])
	})
})
