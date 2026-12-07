/**
 * The gold double rule from the Civic Clarity ADR: 3 px, a 2 px gap, then
 * 1 px, full width. Sits under a page header. Sizes are provisional until the
 * UI-4 check.
 */
export function GoldDoubleRule() {
	return (
		<div aria-hidden="true" className="flex flex-col gap-0.5">
			<div className="bg-gold h-[3px]" />
			<div className="bg-gold h-px" />
		</div>
	)
}
