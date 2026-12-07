"use client"

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/core/lib/utils"

const buttonVariants = cva(
	"focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none hover:cursor-pointer focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-[3px] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
	{
		variants: {
			variant: {
				default: "bg-action text-action-foreground [a]:hover:bg-action/80",
				outline:
					"border-border bg-background text-foreground hover:bg-secondary aria-expanded:bg-secondary",
				secondary:
					"border-muted-foreground bg-secondary text-secondary-foreground hover:bg-primary/10 aria-expanded:bg-primary/10 dark:border-input",
				ghost: "hover:bg-secondary hover:text-foreground aria-expanded:bg-secondary",
				destructive:
					"bg-destructive hover:bg-destructive/90 focus-visible:ring-destructive/30 dark:bg-destructive/80 text-white",
				gold: "bg-gold text-gold-foreground hover:bg-gold/90",
				link: "text-primary underline-offset-4 hover:underline",
			},
			size: {
				"default":
					"h-11 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 sm:h-9",
				"xs": "relative h-6 gap-1 px-2 text-xs after:absolute after:-inset-x-1 after:-inset-y-2.5 in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 sm:after:hidden [&_svg:not([class*='size-'])]:size-3",
				"sm": "h-11 gap-1 px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 sm:h-8 [&_svg:not([class*='size-'])]:size-3.5",
				"lg": "h-12 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3 sm:h-10",
				"icon": "size-11 sm:size-9",
				"icon-xs":
					"relative size-6 after:absolute after:-inset-2.5 in-data-[slot=button-group]:rounded-lg sm:after:hidden [&_svg:not([class*='size-'])]:size-3",
				"icon-sm": "size-11 in-data-[slot=button-group]:rounded-lg sm:size-8",
				"icon-lg": "size-12 sm:size-10",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	}
)

type ButtonVariants = VariantProps<typeof buttonVariants>

type ButtonProps = React.ComponentProps<typeof ButtonPrimitive> & ButtonVariants

function Button({ className, variant = "default", size = "default", ...props }: ButtonProps) {
	return (
		<ButtonPrimitive
			data-slot="button"
			className={cn(buttonVariants({ variant, size }), className)}
			{...props}
		/>
	)
}

export { Button, buttonVariants, type ButtonVariants, type ButtonProps }
