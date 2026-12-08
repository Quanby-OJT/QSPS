import Image from "next/image"

import { cn } from "@/core/lib/utils"

const PHOTOS = {
	hands: {
		src: "/brand/hero-vaccination.jpg",
		alt: "A health worker in gloves giving an injection into an upper arm",
	},
	window: {
		src: "/brand/band-travel.jpg",
		alt: "View of a wing and clouds from an aircraft window",
	},
} as const

/** A repo photo in a navy-tinted rounded frame. `position` is the CSS object-position of the crop. */
export function Photo({
	kind,
	position = "50% 50%",
	sizes,
	priority,
	className,
}: {
	kind: keyof typeof PHOTOS
	position?: string
	sizes: string
	priority?: boolean
	className?: string
}) {
	const p = PHOTOS[kind]

	return (
		<div className={cn("oc-photo", className)}>
			<Image src={p.src} alt={p.alt} fill sizes={sizes} priority={priority} style={{ objectPosition: position }} />
		</div>
	)
}

/** A labelled stand-in for a photo BOQ still has to supply. */
export function PhotoPlaceholder({ n, subject, className }: { n: number; subject: string; className?: string }) {
	return (
		<div className={cn("oc-ph", className)} role="img" aria-label={`Placeholder for photo ${n}: ${subject}`}>
			<strong className="oc-mono">[BOQ-PHOTO-{n}]</strong>
			<span>{subject}</span>
		</div>
	)
}
