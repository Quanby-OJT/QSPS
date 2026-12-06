"use client"

import type { ExpediteDate, ExpediteDates } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { cn } from "@/core/lib/utils"
import { expediteDateLabel } from "@/features/bookings/lib/expedite"
import {
	dateLabel,
	monthGrid,
	monthLabel,
	shiftMonth,
	WEEKDAY_LABELS,
} from "@/features/schedules/lib/calendar"

interface ExpediteDatePickerProps {
	month: string
	onMonthChange: (month: string) => void
	/** The first month that may be shown (today's). */
	minMonth: string
	calendar: ExpediteDates | undefined
	loading: boolean
	error: string | null
	onRetry: () => void
	value: string
	onChange: (date: ExpediteDate) => void
}

const dayClassName =
	"relative flex h-14 flex-col items-center justify-center rounded-md border text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed"

/**
 * RON-297: the month calendar of the Expedite request form. Each date shows
 * whether it is Available (an open slot exists: book it normally) or
 * Unavailable (fully booked, too soon, closed or with no schedule: an
 * expedite request may be sent). Both can be picked, so the form can say
 * right away when a date should be booked normally; past dates and dates
 * beyond the Expedite policy's horizon cannot. The statuses come from the
 * API (`GET /expedite/dates`), which applies the one rule in @repo/contracts.
 */
export function ExpediteDatePicker({
	month,
	onMonthChange,
	minMonth,
	calendar,
	loading,
	error,
	onRetry,
	value,
	onChange,
}: ExpediteDatePickerProps) {
	const byDate = new Map((calendar?.dates ?? []).map(day => [day.date, day]))

	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-center justify-between gap-2">
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={month <= minMonth}
					onClick={() => onMonthChange(shiftMonth(month, -1))}
				>
					Previous
				</Button>
				<p className="text-sm font-medium" aria-live="polite">
					{monthLabel(month)}
				</p>
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={() => onMonthChange(shiftMonth(month, 1))}
				>
					Next
				</Button>
			</div>

			{loading ? (
				<p className="text-muted-foreground text-sm" role="status">
					Checking which dates are available…
				</p>
			) : error ? (
				<div className="flex flex-wrap items-center gap-3" role="alert">
					<p className="text-destructive text-sm">{error}</p>
					<Button type="button" variant="outline" size="sm" onClick={onRetry}>
						Retry
					</Button>
				</div>
			) : (
				<div
					role="grid"
					aria-label={`Dates in ${monthLabel(month)}`}
					className="flex flex-col gap-1"
				>
					<div role="row" className="grid grid-cols-7 gap-1">
						{WEEKDAY_LABELS.map(label => (
							<div
								key={label}
								role="columnheader"
								className="text-muted-foreground text-center text-xs font-medium"
							>
								{label}
							</div>
						))}
					</div>
					{monthGrid(month).map((week, index) => (
						<div key={index} role="row" className="grid grid-cols-7 gap-1">
							{week.map((cell, cellIndex) => {
								if (!cell) return <div key={`empty-${cellIndex}`} role="gridcell" />
								const day = byDate.get(cell.date)
								const selectable =
									day !== undefined && (day.status === "available" || day.requestable)
								const open = day?.status === "available"
								const selected = value === cell.date
								return (
									<div key={cell.date} role="gridcell">
										<button
											type="button"
											disabled={!selectable}
											aria-pressed={selected}
											aria-label={`${dateLabel(cell.date)}: ${
												day
													? open
														? "Available, book normally"
														: day.requestable
															? `Unavailable (${expediteDateLabel(day)}), can be requested`
															: expediteDateLabel(day)
													: "Unknown"
											}`}
											onClick={() => day && onChange(day)}
											className={cn(
												dayClassName,
												"w-full",
												!selectable && "text-muted-foreground border-transparent opacity-50",
												selectable &&
													open &&
													"border-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40",
												selectable &&
													!open &&
													"border-amber-300 bg-amber-50 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40",
												selected && "ring-primary ring-2"
											)}
										>
											<span className="font-medium">{cell.day}</span>
											{selectable ? (
												<span className="text-[10px] leading-tight">
													{open ? "Available" : "Unavailable"}
												</span>
											) : null}
										</button>
									</div>
								)
							})}
						</div>
					))}
					<div className="text-muted-foreground mt-2 flex flex-wrap gap-4 text-xs">
						<span className="flex items-center gap-1.5">
							<span className="inline-block size-3 rounded-sm border border-emerald-300 bg-emerald-50" />
							Available: book normally
						</span>
						<span className="flex items-center gap-1.5">
							<span className="inline-block size-3 rounded-sm border border-amber-300 bg-amber-50" />
							Unavailable: you can send an expedite request
						</span>
					</div>
				</div>
			)}
		</div>
	)
}
