"use client"

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

export function Icon({ icon, className }: { icon: IconSvgElement; className?: string }) {
	return (
		<HugeiconsIcon
			icon={icon}
			className={className}
			strokeWidth={1.75}
			aria-hidden
			style={{ width: "1.5rem", height: "1.5rem" }}
		/>
	)
}
