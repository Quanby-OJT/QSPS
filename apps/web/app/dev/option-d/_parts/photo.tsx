import Image from "next/image"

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

/** A repo photo in a rounded navy-tinted frame. `position` is the CSS object-position of the crop. */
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
		<div className={`od-photo ${className ?? ""}`}>
			<Image
				src={p.src}
				alt={p.alt}
				fill
				sizes={sizes}
				priority={priority}
				style={{ objectPosition: position }}
			/>
		</div>
	)
}
