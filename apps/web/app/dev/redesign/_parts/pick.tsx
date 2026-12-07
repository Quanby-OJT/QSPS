import { Label } from "@/core/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/components/ui/select"

/** A visible label over the themed Select (UI-14). `items` maps each value to its label. */
export function Pick({
	label,
	items,
	defaultValue,
	className = "",
}: {
	label: string
	items: Record<string, string>
	defaultValue: string
	className?: string
}) {
	return (
		<div className={`flex flex-col gap-2 ${className}`}>
			<Label>{label}</Label>
			<Select items={items} defaultValue={defaultValue}>
				<SelectTrigger className="h-10 w-full" aria-label={label}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{Object.entries(items).map(([value, text]) => (
						<SelectItem key={value} value={value}>
							{text}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	)
}
