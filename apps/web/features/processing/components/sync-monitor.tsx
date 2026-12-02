"use client"

import { useState } from "react"

import type { SyncMonitorResponse } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import {
	useResolveSyncMutation,
	useSyncMonitorQuery,
} from "@/features/processing/api/sync-monitor.hooks"

type SyncOperation = SyncMonitorResponse["operations"][number]

function SyncOperationResolution({ operation }: Readonly<{ operation: SyncOperation }>) {
	const resolve = useResolveSyncMutation()
	const [replacementId, setReplacementId] = useState("")
	const [reason, setReason] = useState("")

	function retry() {
		if (operation.kind === "walk-in") {
			const scheduleSlotId = Number(replacementId)
			if (
				!Number.isInteger(scheduleSlotId) ||
				scheduleSlotId < 1 ||
				scheduleSlotId === operation.targetId
			) {
				return
			}
			resolve.mutate({
				clientOpId: operation.clientOpId,
				action: "retry",
				reason,
				retryChanges: { scheduleSlotId },
			})
		} else {
			if (!replacementId.trim()) return
			resolve.mutate({
				clientOpId: operation.clientOpId,
				action: "retry",
				reason,
				retryChanges: { notes: replacementId.trim() },
			})
		}
	}

	const hasReplacement =
		operation.kind === "walk-in"
			? Number.isInteger(Number(replacementId)) &&
				Number(replacementId) > 0 &&
				Number(replacementId) !== operation.targetId
			: Boolean(replacementId.trim())

	return (
		<li className="flex flex-col gap-3 rounded-lg border p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-col">
					<span className="font-medium">
						{operation.kind === "walk-in" ? "Walk-in" : "Assessment"} · {operation.status}
					</span>
					<span className="text-muted-foreground text-xs">
						{operation.kind === "walk-in" ? "Current slot" : "Booking item"}:{" "}
						{operation.targetId ?? "Unknown"}
					</span>
					<span className="font-mono text-xs">{operation.clientOpId}</span>
				</div>
				<time className="text-muted-foreground text-xs" dateTime={operation.capturedAt}>
					{new Intl.DateTimeFormat("en-PH", {
						timeZone: "Asia/Manila",
						dateStyle: "medium",
						timeStyle: "short",
					}).format(new Date(operation.capturedAt))}
				</time>
			</div>
			<p className="text-destructive text-sm">
				{operation.conflictReason ?? "Waiting for a dependency"}
			</p>
			<div className="grid gap-3 sm:grid-cols-2">
				<label className="flex flex-col gap-1 text-sm">
					{operation.kind === "walk-in"
						? "Replacement schedule slot ID"
						: "Replacement assessment note"}
					<Input
						type={operation.kind === "walk-in" ? "number" : "text"}
						min={operation.kind === "walk-in" ? 1 : undefined}
						value={replacementId}
						onChange={event => setReplacementId(event.target.value)}
					/>
				</label>
				<label className="flex flex-col gap-1 text-sm">
					Resolution reason
					<Input value={reason} onChange={event => setReason(event.target.value)} />
				</label>
			</div>
			<div className="flex flex-wrap gap-2">
				<Button
					type="button"
					disabled={!reason.trim() || !hasReplacement || resolve.isPending}
					onClick={retry}
				>
					Retry with change
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={!reason.trim() || resolve.isPending}
					onClick={() =>
						resolve.mutate({
							clientOpId: operation.clientOpId,
							action: "discard",
							reason,
						})
					}
				>
					Discard
				</Button>
			</div>
			{resolve.isError ? <p className="text-destructive text-sm">{resolve.error.message}</p> : null}
		</li>
	)
}

export function SyncMonitor() {
	const monitor = useSyncMonitorQuery()

	if (monitor.isPending) return <p>Loading offline sync operations…</p>
	if (monitor.isError) {
		return <p className="text-destructive">{monitor.error.message}</p>
	}

	return (
		<section className="flex flex-col gap-4">
			<div>
				<h1 className="text-2xl font-semibold">Offline sync monitor</h1>
				<p className="text-muted-foreground text-sm">
					Resolve conflicts or wait for dependent operations to finish.
				</p>
			</div>
			{monitor.data.operations.length === 0 ? (
				<p>No offline sync conflicts need attention.</p>
			) : (
				<ul className="flex flex-col gap-3">
					{monitor.data.operations.map(operation => (
						<SyncOperationResolution key={operation.clientOpId} operation={operation} />
					))}
				</ul>
			)}
		</section>
	)
}
