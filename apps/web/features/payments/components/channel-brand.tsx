import { DemoMarker } from "@/features/demo/components/demo-banner"

const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/

/**
 * RON-285: the brand chip shown beside a checkout channel (GCash, Maya,
 * card, Link.Biz) and the Demo marker when the channel is a simulator.
 * The colour is only a hint from the API; anything but #rrggbb is ignored.
 */
export function ChannelBrand({
	brand,
	colorHint,
	isSimulated,
}: {
	brand: string | null
	colorHint: string | null
	isSimulated: boolean
}) {
	const colour = colorHint && HEX_COLOUR.test(colorHint) ? colorHint : null
	return (
		<>
			{brand ? (
				<span
					aria-hidden="true"
					data-brand={brand}
					className="bg-muted inline-block size-3 shrink-0 rounded-full"
					style={colour ? { backgroundColor: colour } : undefined}
				/>
			) : null}
			{isSimulated ? <DemoMarker /> : null}
		</>
	)
}
