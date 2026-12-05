"use client"

import { useState } from "react"
import { toast } from "sonner"

import type {
	ArchivedNotification,
	ArchivedPaymentEvent,
	ArchiveRetrievalClass,
	ArchiveSearchRequest,
} from "@repo/contracts"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import {
	useArchiveExportMutation,
	useArchiveSearchQuery,
} from "@/features/archive/api/archive.hooks"

const CLASS_LABELS: Record<ArchiveRetrievalClass, string> = {
	notifications: "Notifications",
	payment_events: "Payment events",
}

const MANILA_TIME = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

type OpenRecord =
	| { dataClass: "notifications"; entry: ArchivedNotification }
	| { dataClass: "payment_events"; entry: ArchivedPaymentEvent }

/**
 * RON-244 (TOR R173): find, view and export archived notifications and
 * payment events. Searches run only when submitted, because each one is
 * written to the audit trail.
 */
export function ArchiveRetrieval({ canExport }: { canExport: boolean }) {
	const [dataClass, setDataClass] = useState<ArchiveRetrievalClass>("notifications")
	const [from, setFrom] = useState("")
	const [to, setTo] = useState("")
	const [reference, setReference] = useState("")
	const [submitted, setSubmitted] = useState<ArchiveSearchRequest | null>(null)
	const [open, setOpen] = useState<OpenRecord | null>(null)

	const search = useArchiveSearchQuery(dataClass, submitted)
	const exportCsv = useArchiveExportMutation()

	function currentFilter(): ArchiveSearchRequest | null {
		if (from && to && from > to) {
			toast.error("The From date is after the To date")
			return null
		}
		return {
			from: from || undefined,
			to: to || undefined,
			reference: reference.trim() || undefined,
		}
	}

	function submit(event: React.FormEvent) {
		event.preventDefault()
		const filter = currentFilter()
		if (filter) setSubmitted(filter)
	}

	function download() {
		const filter = currentFilter()
		if (!filter) return
		exportCsv.mutate(
			{ dataClass, ...filter },
			{
				onSuccess: res =>
					toast.success(
						`Exported ${res.rowCount} archived ${CLASS_LABELS[dataClass].toLowerCase()}${
							res.truncated ? " (the newest 500; narrow the dates for older ones)" : ""
						}`
					),
				onError: error => toast.error(error.message),
			}
		)
	}

	const result = search.data

	return (
		<section className="flex flex-col gap-3" aria-labelledby="archive-retrieval-heading">
			<div>
				<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
				<h2 id="archive-retrieval-heading" className="text-lg font-bold tracking-tight">
					Archived notifications and payment events
				</h2>
				<p className="text-muted-foreground text-sm">
					Records the retention policy moved to the archive. Search by date and by a reference
					(booking reference, user, provider event or payment id). Each search and export is
					recorded in the audit log.
				</p>
			</div>

			<form
				onSubmit={submit}
				className="bg-card flex flex-wrap items-end gap-3 rounded-xl border p-4"
			>
				<div className="flex flex-col gap-2">
					<Label htmlFor="archive-class">Archive</Label>
					<Select
						value={dataClass}
						onValueChange={value => {
							if (!value) return
							setDataClass(value as ArchiveRetrievalClass)
							setSubmitted(null)
						}}
					>
						<SelectTrigger id="archive-class" className="w-48" aria-label="Archive">
							<SelectValue>{CLASS_LABELS[dataClass]}</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="notifications">Notifications</SelectItem>
							<SelectItem value="payment_events">Payment events</SelectItem>
						</SelectContent>
					</Select>
				</div>
				<div className="flex flex-col gap-2">
					<Label htmlFor="archive-from">From</Label>
					<Input
						id="archive-from"
						type="date"
						value={from}
						onChange={event => setFrom(event.target.value)}
						className="w-40"
					/>
				</div>
				<div className="flex flex-col gap-2">
					<Label htmlFor="archive-to">To</Label>
					<Input
						id="archive-to"
						type="date"
						value={to}
						onChange={event => setTo(event.target.value)}
						className="w-40"
					/>
				</div>
				<div className="flex min-w-0 flex-1 basis-56 flex-col gap-2">
					<Label htmlFor="archive-reference">Reference</Label>
					<Input
						id="archive-reference"
						value={reference}
						onChange={event => setReference(event.target.value)}
						placeholder="QSPS-260115-AB12CD, evt_123, user id…"
						maxLength={200}
					/>
				</div>
				<Button type="submit" disabled={search.isFetching}>
					{search.isFetching ? "Searching…" : "Search archive"}
				</Button>
				{canExport ? (
					<Button type="button" variant="outline" onClick={download} disabled={exportCsv.isPending}>
						{exportCsv.isPending ? "Exporting…" : "Export CSV"}
					</Button>
				) : null}
			</form>

			{search.isError ? (
				<p role="alert" className="text-destructive text-sm">
					{search.error.message}
				</p>
			) : null}

			{result ? (
				<>
					{result.unreadableFiles > 0 ? (
						<p role="alert" className="text-destructive text-sm">
							{result.unreadableFiles} archive file(s) could not be read or did not match their
							checksum.
						</p>
					) : null}
					{result.truncated ? (
						<p className="text-muted-foreground text-sm">
							Only the newest 500 matches are shown; narrow the dates to see older ones.
						</p>
					) : null}
					{result.entries.length === 0 ? (
						<p className="text-muted-foreground rounded-xl border p-6 text-sm" role="status">
							No archived {CLASS_LABELS[result.dataClass].toLowerCase()} match these filters.
						</p>
					) : (
						<div className="overflow-x-auto rounded-lg border">
							<Table>
								<TableHeader className="bg-muted/50">
									{result.dataClass === "notifications" ? (
										<TableRow>
											<TableHead scope="col">Queued</TableHead>
											<TableHead scope="col">Template</TableHead>
											<TableHead scope="col">Channel</TableHead>
											<TableHead scope="col">User</TableHead>
											<TableHead scope="col">Status</TableHead>
											<TableHead scope="col" className="w-0 text-right">
												<span className="sr-only">Open</span>
											</TableHead>
										</TableRow>
									) : (
										<TableRow>
											<TableHead scope="col">Received</TableHead>
											<TableHead scope="col">Provider</TableHead>
											<TableHead scope="col">Provider event</TableHead>
											<TableHead scope="col">Payment</TableHead>
											<TableHead scope="col">Signature</TableHead>
											<TableHead scope="col" className="w-0 text-right">
												<span className="sr-only">Open</span>
											</TableHead>
										</TableRow>
									)}
								</TableHeader>
								<TableBody>
									{result.dataClass === "notifications"
										? result.entries.map(entry => (
												<TableRow key={entry.id}>
													<TableCell className="whitespace-nowrap">
														{MANILA_TIME.format(entry.createdAt)}
													</TableCell>
													<TableCell>{entry.template}</TableCell>
													<TableCell>{entry.channel}</TableCell>
													<TableCell className="text-xs break-all">{entry.userId}</TableCell>
													<TableCell>
														<Badge variant={entry.status === "sent" ? "default" : "secondary"}>
															{entry.status}
														</Badge>
													</TableCell>
													<TableCell className="text-right">
														<Button
															variant="outline"
															size="sm"
															onClick={() => setOpen({ dataClass: "notifications", entry })}
														>
															View
														</Button>
													</TableCell>
												</TableRow>
											))
										: result.entries.map(entry => (
												<TableRow key={entry.id}>
													<TableCell className="whitespace-nowrap">
														{MANILA_TIME.format(entry.createdAt)}
													</TableCell>
													<TableCell>{entry.providerCode}</TableCell>
													<TableCell className="text-xs break-all">
														{entry.providerEventId}
													</TableCell>
													<TableCell>{entry.paymentId ?? "—"}</TableCell>
													<TableCell>
														<Badge variant={entry.signatureValid ? "default" : "destructive"}>
															{entry.signatureValid ? "Valid" : "Invalid"}
														</Badge>
													</TableCell>
													<TableCell className="text-right">
														<Button
															variant="outline"
															size="sm"
															onClick={() => setOpen({ dataClass: "payment_events", entry })}
														>
															View
														</Button>
													</TableCell>
												</TableRow>
											))}
								</TableBody>
							</Table>
						</div>
					)}
				</>
			) : null}

			<Dialog open={open !== null} onOpenChange={value => !value && setOpen(null)}>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>
							{open?.dataClass === "notifications"
								? `Archived notification #${open.entry.id}`
								: open
									? `Archived payment event #${open.entry.id}`
									: ""}
						</DialogTitle>
						<DialogDescription>
							Read-only copy from the archive. It cannot be edited or removed.
						</DialogDescription>
					</DialogHeader>
					{open ? (
						<pre className="bg-muted max-h-[60vh] overflow-auto rounded-lg p-3 text-xs break-all whitespace-pre-wrap">
							{JSON.stringify(open.entry, null, 2)}
						</pre>
					) : null}
				</DialogContent>
			</Dialog>
		</section>
	)
}
