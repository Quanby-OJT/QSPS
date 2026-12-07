import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { Button } from "@/core/components/ui/button"
import { buttonVariants } from "@/core/components/ui/button-variants"
import { Field, FieldDescription, FieldError } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { StatusBadge } from "@/core/components/ui/status-badge"
import { Switch } from "@/core/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { clientStatusTone, itemStatusTone } from "@/features/bookings/lib/booking-display"

describe("Button", () => {
	it.each([
		"default",
		"secondary",
		"outline",
		"ghost",
		"destructive",
		"gold",
		"onDark",
		"link",
	] as const)("renders the %s variant", variant => {
		render(<Button variant={variant}>Go</Button>)
		expect(screen.getByRole("button", { name: "Go" })).toBeInTheDocument()
	})

	it("onDark is an outline button with navy-foreground text", () => {
		render(<Button variant="onDark">Go</Button>)
		const cls = screen.getByRole("button").className
		expect(cls).toContain("text-navy-foreground")
		expect(cls).toContain("border-navy-foreground/60!")
	})

	it("buttonVariants styles a link from a server component", () => {
		render(
			<a href="/x" className={buttonVariants({ variant: "gold", size: "lg" })}>
				Go
			</a>
		)
		const cls = screen.getByRole("link", { name: "Go" }).className
		expect(cls).toContain("bg-gold")
		expect(cls).toContain("h-12")
	})

	it("is 44 px tall under sm and compact from sm up", () => {
		render(<Button>Go</Button>)
		const cls = screen.getByRole("button").className
		expect(cls).toContain("h-11")
		expect(cls).toContain("sm:h-9")
	})

	it("xs stays small but has a 44 px tap area under sm", () => {
		render(<Button size="xs">Go</Button>)
		const cls = screen.getByRole("button").className
		expect(cls).toContain("h-6")
		expect(cls).toContain("after:-inset-y-2.5")
		expect(cls).toContain("sm:after:hidden")
	})

	it("secondary has a border so it differs from ghost", () => {
		render(<Button variant="secondary">Go</Button>)
		const cls = screen.getByRole("button").className
		expect(cls).toContain("border-muted-foreground")
		expect(cls).toContain("dark:border-input")
	})

	it("gold uses the gold fill with its own foreground", () => {
		render(<Button variant="gold">Go</Button>)
		expect(screen.getByRole("button").className).toContain("bg-gold text-gold-foreground")
	})

	it("fires onClick", async () => {
		const onClick = vi.fn()
		render(<Button onClick={onClick}>Go</Button>)
		await userEvent.click(screen.getByRole("button"))
		expect(onClick).toHaveBeenCalledOnce()
	})
})

describe("StatusBadge", () => {
	it.each(["success", "warning", "destructive", "info", "neutral"] as const)(
		"shows a word and a hidden dot for %s",
		tone => {
			const { container } = render(<StatusBadge tone={tone}>Paid</StatusBadge>)
			expect(screen.getByText("Paid")).toBeInTheDocument()
			expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull()
			expect(container.firstElementChild).toHaveAttribute("data-tone", tone)
		}
	)

	it("maps booking statuses to tones", () => {
		expect(clientStatusTone("Paid")).toBe("success")
		expect(clientStatusTone("Pending")).toBe("warning")
		expect(clientStatusTone("Cancelled")).toBe("destructive")
		expect(itemStatusTone("issued")).toBe("success")
		expect(itemStatusTone("booked")).toBe("info")
		expect(itemStatusTone("returned")).toBe("warning")
		expect(itemStatusTone("no_show")).toBe("destructive")
	})
})

describe("Input, Textarea and field messages", () => {
	it("are 44 px tall under sm", () => {
		render(
			<>
				<Input aria-label="name" />
				<Textarea aria-label="notes" />
			</>
		)
		expect(screen.getByLabelText("name").className).toContain("h-11")
		expect(screen.getByLabelText("name").className).toContain("sm:h-9")
	})

	it("shows the error and the help text", () => {
		render(
			<Field data-invalid>
				<Input aria-label="email" aria-invalid />
				<FieldDescription>We never share it.</FieldDescription>
				<FieldError>Enter an email address.</FieldError>
			</Field>
		)
		expect(screen.getByText("We never share it.")).toBeInTheDocument()
		expect(screen.getByRole("alert")).toHaveTextContent("Enter an email address.")
	})
})

describe("Switch", () => {
	it("toggles with the keyboard", async () => {
		render(<Switch aria-label="Notify me" />)
		const sw = screen.getByRole("switch", { name: "Notify me" })
		sw.focus()
		await userEvent.keyboard(" ")
		expect(sw).toHaveAttribute("aria-checked", "true")
	})
})

describe("Tabs", () => {
	it("defaults to the underline style and switches with the arrow key", async () => {
		render(
			<Tabs defaultValue="a">
				<TabsList>
					<TabsTrigger value="a">A</TabsTrigger>
					<TabsTrigger value="b">B</TabsTrigger>
				</TabsList>
				<TabsContent value="a">One</TabsContent>
				<TabsContent value="b">Two</TabsContent>
			</Tabs>
		)
		expect(screen.getByRole("tablist")).toHaveAttribute("data-variant", "line")
		screen.getByRole("tab", { name: "A" }).focus()
		await userEvent.keyboard("{ArrowRight}{Enter}")
		expect(screen.getByRole("tab", { name: "B" })).toHaveAttribute("aria-selected", "true")
	})
})
