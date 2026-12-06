"use client"

import type { Route } from "next"
import Link from "next/link"
import { useQueries } from "@tanstack/react-query"
import { toast } from "sonner"

import type { CheckInPaymentRequiredData, CheckInRefusedItem } from "@repo/contracts"

import { Button, buttonVariants } from "@/core/components/ui/button"
import { cn } from "@/core/lib/utils"
import { usePrintRequestForPaymentMutation } from "@/features/processing/api/printouts.hooks"
import { fetchProcessingItem, processingKeys } from "@/features/processing/api/processing.hooks"
import { itemStatusLabel } from "@/features/processing/lib/labels"
import { printoutsFor } from "@/features/processing/lib/printouts"

export interface CheckInPaymentRequiredViewProps {
	/** The API's refusal, e.g. "Payment required: booking X is not paid yet, ...". */
	message: string
	referenceNumber: string
	items: readonly CheckInRefusedItem[]
	/** Items for which the Request for Payment may be printed (same rule as the item page). */
	requestForPaymentItemIds: ReadonlySet<number>
	printingRequest: boolean
	onPrintRequest: () => void
	onDismiss: () => void
}

/**
 * What staff see under the check-in box when the Booking is not
 * paid. The client is still not checked in; each item in the caller's Scope
 * links to its processing page, and a Physical Examination item awaiting
 * payment offers the Request for Payment (TOR R123).
 */
export function CheckInPaymentRequiredView({
	message,
	referenceNumber,
	items,
	requestForPaymentItemIds,
	printingRequest,
	onPrintRequest,
	onDismiss,
}: CheckInPaymentRequiredViewProps) {
	return (
		<div
			className="border-destructive/30 bg-destructive/5 flex flex-col gap-3 rounded-xl border p-4"
			role="alert"
			aria-label={`Booking ${referenceNumber} is not paid`}
		>
			<div className="flex flex-wrap items-start justify-between gap-2">
				<p className="text-sm">{message}</p>
				<Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
					Dismiss
				</Button>
			</div>
			{items.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					None of this booking&apos;s services are in your scope.
				</p>
			) : (
				<ul className="flex flex-col gap-2">
					{items.map(item => (
						<li
							key={item.bookingItemId}
							className="bg-card flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
						>
							<div className="min-w-0 text-sm">
								<p className="font-medium">{item.serviceName}</p>
								<p className="text-muted-foreground">
									{item.locationName} · {itemStatusLabel(item.status)}
								</p>
							</div>
							<div className="flex flex-wrap gap-2">
								{requestForPaymentItemIds.has(item.bookingItemId) ? (
									<Button
										type="button"
										size="sm"
										variant="outline"
										onClick={onPrintRequest}
										disabled={printingRequest}
									>
										{printingRequest ? "Opening the request" : "Print Request for Payment"}
									</Button>
								) : null}
								<Link
									href={`/processing/${item.bookingItemId}` as Route}
									className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
									aria-label={`Open ${item.serviceName}`}
								>
									Open
								</Link>
							</div>
						</li>
					))}
				</ul>
			)}
		</div>
	)
}

export interface CheckInPaymentRequiredProps {
	message: string
	details: CheckInPaymentRequiredData
	/** Holds `certificates.documents:print`. */
	canPrint: boolean
	onDismiss: () => void
}

/**
 * Loads each listed item (the same read as its processing page) to
 * decide the Request for Payment button with `printoutsFor`, and prints it
 * for the Booking.
 */
export function CheckInPaymentRequired({
	message,
	details,
	canPrint,
	onDismiss,
}: CheckInPaymentRequiredProps) {
	const request = usePrintRequestForPaymentMutation()
	const itemQueries = useQueries({
		queries: details.items.map(item => ({
			queryKey: processingKeys.item(item.bookingItemId),
			queryFn: () => fetchProcessingItem(item.bookingItemId),
			enabled: canPrint,
		})),
	})

	const requestForPaymentItemIds = new Set<number>()
	for (const query of itemQueries) {
		const item = query.data
		if (item && printoutsFor(item, canPrint).showRequestForPayment) {
			requestForPaymentItemIds.add(item.bookingItemId)
		}
	}

	async function printRequest() {
		// Opened from the click itself, or pop-up blockers refuse the tab.
		const target = window.open("", "_blank")
		try {
			await request.mutateAsync({ bookingId: details.bookingId, target })
			toast.success("Request for Payment opened")
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not print the Request for Payment"
			)
		}
	}

	return (
		<CheckInPaymentRequiredView
			message={message}
			referenceNumber={details.referenceNumber}
			items={details.items}
			requestForPaymentItemIds={requestForPaymentItemIds}
			printingRequest={request.isPending}
			onPrintRequest={() => void printRequest()}
			onDismiss={onDismiss}
		/>
	)
}
