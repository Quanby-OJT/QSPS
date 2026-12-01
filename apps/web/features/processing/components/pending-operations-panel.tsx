"use client"

import { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { Badge } from "@/core/components/ui/badge"
import {
	listPendingOfflineOperations,
	type PendingOfflineOperation,
} from "@/features/processing/api/offline-mutations"

const manilaFormatter = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

/**
 * Displays the current user's pending offline entries saved on this device,
 * including across browser close/reopen while still offline (OFF-1).
 */
export function PendingOperationsPanel() {
	const queryClient = useQueryClient()
	const [entries, setEntries] = useState<PendingOfflineOperation[]>(() =>
		listPendingOfflineOperations(queryClient)
	)

	useEffect(() => {
		const refresh = () => setEntries(listPendingOfflineOperations(queryClient))
		refresh()
		// Defer: the mutation cache notifies while other components render.
		return queryClient.getMutationCache().subscribe(() => queueMicrotask(refresh))
	}, [queryClient])

	if (entries.length === 0) return null

	return (
		<section
			aria-label="Pending offline operations"
			className="bg-card flex flex-col gap-3 rounded-xl border p-4"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 className="text-sm font-semibold">Pending offline entries</h2>
					<p className="text-muted-foreground text-xs">
						Encrypted on this device and queued with a client operation ID.
					</p>
				</div>
				<Badge variant="secondary">{entries.length} queued</Badge>
			</div>

			<ol className="flex flex-col gap-2">
				{entries.map(entry => (
					<li
						key={entry.clientOpId}
						className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
					>
						<div className="flex min-w-0 flex-col gap-0.5">
							<div className="flex flex-wrap items-center gap-2">
								<Badge variant="outline">
									{entry.kind === "walk-in" ? "Walk-in" : "Assessment"}
								</Badge>
								<span className="font-medium">{entry.summary}</span>
							</div>
							<span className="text-muted-foreground font-mono text-xs">
								ID: {entry.clientOpId}
							</span>
						</div>
						<div className="flex items-center gap-2">
							<time
								dateTime={entry.createdAt.toISOString()}
								className="text-muted-foreground text-xs"
							>
								{manilaFormatter.format(entry.createdAt)}
							</time>
							<Badge variant={entry.status === "failed" ? "destructive" : "secondary"}>
								{entry.status === "failed"
									? "Needs attention"
									: entry.status === "syncing"
										? "Syncing"
										: "Queued offline"}
							</Badge>
						</div>
					</li>
				))}
			</ol>
		</section>
	)
}
