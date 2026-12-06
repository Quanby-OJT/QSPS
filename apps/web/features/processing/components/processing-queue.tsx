"use client"

import { useEffect, useRef, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button, buttonVariants } from "@/core/components/ui/button"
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
import { useHydrated } from "@/core/hooks/use-hydrated"
import { formatReferenceInput } from "@/core/lib/reference-number"
import { cn } from "@/core/lib/utils"
import { useIsQueryLoading } from "@/services/tanstack-query/use-query-loading"
import {
	CheckInPaymentRequiredError,
	fetchProcessingItem,
	processingKeys,
	useCheckInMutation,
	useProcessingQueueQuery,
} from "@/features/processing/api/processing.hooks"
import { CheckInPaymentRequired } from "@/features/processing/components/check-in-payment-required"
import { OfflineBanner } from "@/features/processing/components/offline-banner"
import { PendingOperationsPanel } from "@/features/processing/components/pending-operations-panel"
import { itemStatusLabel } from "@/features/processing/lib/labels"
import { useOnlineStatus } from "@/features/pwa/lib/use-online-status"
import { manilaDateKey, slotTimeRange } from "@/features/schedules/lib/calendar"

/**
 * Processing queue (PRC-1 & OFF-1): today's Booking Items at the staff user's
 * Location, and a box to check a client in.
 */
export function ProcessingQueue({
	canUseOffline = false,
	canPrint = false,
}: {
	canUseOffline?: boolean
	/** Holds `certificates.documents:print` (Request for Payment on an unpaid check-in). */
	canPrint?: boolean
}) {
	const router = useRouter()
	const queryClient = useQueryClient()
	const isOnline = useOnlineStatus()
	const [date, setDate] = useState(() => manilaDateKey(new Date()))
	const [referenceNumber, setReferenceNumber] = useState("")
	// RON-252: the Location a multi-location officer is working at; unset
	// means the first Location in their Scope (the server's default).
	const [activeLocationId, setActiveLocationId] = useState<number | undefined>(undefined)
	const inputRef = useRef<HTMLInputElement>(null)
	// The last check-in refused because the Booking is not paid.
	const [unpaid, setUnpaid] = useState<CheckInPaymentRequiredError | null>(null)

	const queue = useProcessingQueueQuery(date, activeLocationId)
	const checkIn = useCheckInMutation()
	const isQueryLoading = useIsQueryLoading()
	const hydrated = useHydrated()

	const loading = !hydrated || isQueryLoading(queue)
	const data = loading ? undefined : queue.data
	const location = data?.location
	// Missing from a queue cached before RON-252.
	const stations = data?.locations ?? []
	const items = data?.items ?? []
	const offlineBlocked = !isOnline && !canUseOffline

	// Warm today's queue items into the persisted cache while online so staff
	// with `processing.offline:use` can open and assess them if connectivity drops.
	useEffect(() => {
		const todays = data?.items ?? []
		if (!isOnline || !canUseOffline || todays.length === 0) return
		for (const item of todays) {
			void queryClient.prefetchQuery({
				queryKey: processingKeys.item(item.bookingItemId),
				queryFn: () => fetchProcessingItem(item.bookingItemId),
			})
		}
	}, [isOnline, canUseOffline, data, queryClient])

	async function checkInByReference(value: string) {
		if (!value || offlineBlocked) return
		setUnpaid(null)
		try {
			const result = await checkIn.mutateAsync({
				referenceNumber: value,
				locationId: location?.id,
			})
			setReferenceNumber("")
			const [first] = result.items
			toast.success(`${first?.client.name ?? "Client"} is checked in`)
			if (result.items.length === 1 && first) {
				router.push(`/processing/${first.bookingItemId}` as Route)
			}
		} catch (error) {
			if (error instanceof CheckInPaymentRequiredError) {
				// Shown under the check-in box with links to the booking's items.
				setUnpaid(error)
			} else {
				toast.error(error instanceof Error ? error.message : "Could not check the client in")
			}
			inputRef.current?.select()
		}
	}

	function submitCheckIn(event: React.FormEvent) {
		event.preventDefault()
		void checkInByReference(referenceNumber.trim().toUpperCase())
	}

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				title="Processing"
				description={
					location
						? `Clients booked at ${location.name}. Check a client in, then verify and assess.`
						: "Check clients in, verify their information and assess their booking."
				}
			/>

			<OfflineBanner canUseOffline={canUseOffline} />
			<PendingOperationsPanel />

			<form
				onSubmit={submitCheckIn}
				className="bg-card flex flex-wrap items-end gap-3 rounded-xl border p-4"
			>
				<div className="flex min-w-0 flex-1 basis-64 flex-col gap-2">
					<Label htmlFor="reference-number">Scan the QR code or enter the Reference Number</Label>
					<Input
						id="reference-number"
						ref={inputRef}
						value={referenceNumber}
						onChange={event => setReferenceNumber(formatReferenceInput(event.target.value))}
						placeholder="QSPS-261117-AB12CD"
						autoComplete="off"
						autoFocus
						disabled={offlineBlocked || !isOnline}
						className="font-mono uppercase"
					/>
				</div>
				<Button
					type="submit"
					className="w-full sm:w-auto"
					disabled={offlineBlocked || !isOnline || checkIn.isPending || !referenceNumber.trim()}
				>
					{checkIn.isPending ? "Checking in…" : "Check in"}
				</Button>
			</form>

			{unpaid ? (
				<CheckInPaymentRequired
					message={unpaid.message}
					details={unpaid.details}
					canPrint={canPrint}
					onDismiss={() => setUnpaid(null)}
				/>
			) : null}

			<div className="flex flex-wrap items-end justify-between gap-3">
				<div className="flex flex-wrap items-end gap-3">
					{stations.length > 1 ? (
						<div className="flex flex-col gap-2">
							<Label htmlFor="queue-location">Location</Label>
							<Select
								value={location ? String(location.id) : ""}
								onValueChange={value => value && setActiveLocationId(Number(value))}
							>
								<SelectTrigger id="queue-location" aria-label="Active location" className="w-56">
									<SelectValue>{location?.name ?? "Select a location"}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{stations.map(station => (
										<SelectItem key={station.id} value={String(station.id)}>
											{station.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					) : null}
					<div className="flex flex-col gap-2">
						<Label htmlFor="queue-date">Date</Label>
						<Input
							id="queue-date"
							type="date"
							value={date}
							onChange={event => event.target.value && setDate(event.target.value)}
							className="w-44"
						/>
					</div>
				</div>
				<p className="text-muted-foreground text-sm">{data ? `${items.length} booked` : null}</p>
			</div>

			{loading ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading the queue…
				</p>
			) : queue.error && items.length === 0 ? (
				<p className="text-destructive text-sm" role="alert">
					{queue.error.message}
				</p>
			) : !location ? (
				<p className="text-muted-foreground rounded-xl border p-6 text-sm">
					Your account is not assigned to a BOQ location yet, so there is no queue to show. Ask an
					administrator to assign you to your station.
				</p>
			) : items.length === 0 ? (
				<p className="text-muted-foreground rounded-xl border p-6 text-sm">
					No clients are booked at {location.name} on this date.
				</p>
			) : (
				<div className="overflow-x-auto rounded-xl border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Time</TableHead>
								<TableHead>Client</TableHead>
								<TableHead>Service</TableHead>
								<TableHead>Reference Number</TableHead>
								<TableHead>Payment</TableHead>
								<TableHead>Status</TableHead>
								<TableHead className="text-right">Action</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{items.map(item => (
								<TableRow key={item.bookingItemId}>
									<TableCell className="whitespace-nowrap">{slotTimeRange(item)}</TableCell>
									<TableCell className="font-medium">{item.clientName}</TableCell>
									<TableCell>{item.serviceName}</TableCell>
									<TableCell className="font-mono text-xs">{item.referenceNumber}</TableCell>
									<TableCell>
										<Badge variant={item.paymentStatus === "paid" ? "secondary" : "destructive"}>
											{item.paymentStatus === "paid" ? "Paid" : "Unpaid"}
										</Badge>
									</TableCell>
									<TableCell>{itemStatusLabel(item.status)}</TableCell>
									<TableCell className="text-right">
										{item.status === "booked" && item.paymentStatus !== "paid" && (
											<Link
												href={`/processing/${item.bookingItemId}` as Route}
												className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mr-2")}
											>
												Open
											</Link>
										)}
										{item.status === "booked" ? (
											<Button
												type="button"
												size="sm"
												variant="outline"
												disabled={
													offlineBlocked ||
													!isOnline ||
													checkIn.isPending ||
													item.paymentStatus !== "paid"
												}
												title={
													item.paymentStatus === "paid"
														? undefined
														: "Payment required before check-in"
												}
												onClick={() => void checkInByReference(item.referenceNumber)}
											>
												Check in
											</Button>
										) : (
											<Link
												href={`/processing/${item.bookingItemId}` as Route}
												className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
											>
												Open
											</Link>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			)}
		</section>
	)
}
