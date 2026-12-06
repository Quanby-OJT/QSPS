"use client"

import { DASHBOARD_COMPONENT_IDS, type DashboardComponentId } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"

export const componentLabels = {
	"applicants": "Applicants",
	"collections": "Collections",
	"bookings-by-status": "Bookings by status",
	"no-show-rate": "No-show rate",
	"payment-channel-mix": "Payment channel mix",
	"vaccinations-by-vaccine": "Vaccinations by vaccine",
	"documents-by-type": "Documents issued by type",
	"slot-utilisation": "Slot utilization",
	"pending-approvals": "Pending approvals",
} satisfies Record<DashboardComponentId, string>

export function DashboardComponentEditor({
	components,
	onChange,
	disabled = false,
}: {
	components: readonly DashboardComponentId[]
	onChange: (components: DashboardComponentId[]) => void
	disabled?: boolean
}) {
	function move(index: number, delta: -1 | 1) {
		const destination = index + delta
		const current = components[index]
		const other = components[destination]
		if (current === undefined || other === undefined) return

		const next = [...components]
		next[index] = other
		next[destination] = current
		onChange(next)
	}

	const available = DASHBOARD_COMPONENT_IDS.filter(id => !components.includes(id))

	return (
		<div className="space-y-4">
			<section className="space-y-2" aria-label="Selected components">
				<h3 className="text-sm font-semibold">Selected components</h3>
				{components.length === 0 && (
					<p className="text-muted-foreground text-sm">Choose a component to add.</p>
				)}
				<ol className="divide-y rounded-md border empty:hidden">
					{components.map((id, index) => {
						const label = componentLabels[id]

						return (
							<li key={id} className="flex flex-wrap items-center justify-between gap-2 p-2">
								<span className="text-sm">{label}</span>
								<div className="flex flex-wrap gap-1">
									<Button
										type="button"
										size="sm"
										variant="ghost"
										aria-label={`Move ${label} up`}
										disabled={disabled || index === 0}
										onClick={() => move(index, -1)}
									>
										Up
									</Button>
									<Button
										type="button"
										size="sm"
										variant="ghost"
										aria-label={`Move ${label} down`}
										disabled={disabled || index === components.length - 1}
										onClick={() => move(index, 1)}
									>
										Down
									</Button>
									<Button
										type="button"
										size="sm"
										variant="ghost"
										aria-label={`Remove ${label}`}
										disabled={disabled}
										onClick={() => onChange(components.filter(item => item !== id))}
									>
										Remove
									</Button>
								</div>
							</li>
						)
					})}
				</ol>
			</section>

			{available.length > 0 && (
				<section className="space-y-2" aria-label="Available components">
					<h3 className="text-sm font-semibold">Available components</h3>
					<div className="flex flex-wrap gap-2">
						{available.map(id => (
							<Button
								key={id}
								type="button"
								size="sm"
								variant="outline"
								disabled={disabled}
								onClick={() => onChange([...components, id])}
							>
								Add {componentLabels[id]}
							</Button>
						))}
					</div>
				</section>
			)}
		</div>
	)
}
