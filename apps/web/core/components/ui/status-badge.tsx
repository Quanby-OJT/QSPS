import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/core/lib/utils"

const statusBadgeVariants = cva(
	"inline-flex w-fit shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
	{
		variants: {
			tone: {
				success: "border-success/30 bg-success/10 text-success",
				warning: "border-warning/30 bg-warning/10 text-warning",
				destructive: "border-destructive/30 bg-destructive/10 text-destructive",
				info: "border-action/30 bg-action/10 text-primary",
				neutral: "border-border bg-secondary text-secondary-foreground",
			},
		},
		defaultVariants: { tone: "neutral" },
	}
)

type StatusTone = NonNullable<VariantProps<typeof statusBadgeVariants>["tone"]>

/** Dot plus a word, so status never relies on colour alone. */
function StatusBadge({
	tone,
	className,
	children,
	...props
}: React.ComponentProps<"span"> & VariantProps<typeof statusBadgeVariants>) {
	return (
		<span
			data-slot="status-badge"
			data-tone={tone ?? "neutral"}
			className={cn(statusBadgeVariants({ tone }), className)}
			{...props}
		>
			<span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
			{children}
		</span>
	)
}

export { StatusBadge, statusBadgeVariants, type StatusTone }
