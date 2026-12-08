"use client"

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

export function Icon({ icon, className }: { icon: IconSvgElement; className?: string }) {
	return <HugeiconsIcon icon={icon} className={className ?? "size-5"} strokeWidth={1.75} aria-hidden />
}
