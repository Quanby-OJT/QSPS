import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/core/lib/utils"

const statusBadgeVariants = cva(
	"inline-flex w-fit shrink-0 items-center gap-2 text-xs font-medium whitespace-nowrap",
	{
		variants: {
			tone: {
				success: "text-success",
				warning: "text-warning",
				destructive: "text-destructive",
				info: "text-primary",
				neutral: "text-muted-foreground",
			},
		},
		defaultVariants: { tone: "neutral" },
	}
)

type StatusTone = NonNullable<VariantProps<typeof statusBadgeVariants>["tone"]>

/** Dot plus a word, plain text with no border or pill, so status never relies on colour alone. */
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
			<span aria-hidden className="size-2 shrink-0 rounded-full bg-current" />
			{children}
		</span>
	)
}

export { StatusBadge, statusBadgeVariants, type StatusTone }
