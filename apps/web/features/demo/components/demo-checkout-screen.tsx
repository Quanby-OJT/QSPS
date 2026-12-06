"use client"

import { useState } from "react"

import type { DemoCheckout, DemoCheckoutOutcome, DemoCheckoutResult } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { ApiError } from "@/core/lib/api-error"
import { DemoMarker } from "@/features/demo/components/demo-banner"
import { feeInPesos } from "@/features/services/lib/fee"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export interface DemoCheckoutLink {
	providerCode: string
	transactionNumber: string
	return: string
	sig: string
}

const CHOICES: { outcome: DemoCheckoutOutcome; label: string; variant: "default" | "outline" }[] = [
	{ outcome: "success", label: "Pay (simulate success)", variant: "default" },
	{ outcome: "failure", label: "Simulate failure", variant: "outline" },
	{ outcome: "cancel", label: "Cancel payment", variant: "outline" },
	{ outcome: "timeout", label: "Simulate timeout", variant: "outline" },
]

async function complete(link: DemoCheckoutLink, outcome: DemoCheckoutOutcome) {
	const response = await fetch(
		`${API_BASE}/demo/checkout/${encodeURIComponent(link.providerCode)}/${encodeURIComponent(link.transactionNumber)}/complete`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ...link, outcome }),
		}
	)
	if (!response.ok) {
		throw new ApiError(
			response.status,
			`The demo gateway could not process this (${response.status}).`
		)
	}
	return (await response.json()) as DemoCheckoutResult
}

/**
 * RON-285: the mock checkout of a demo gateway. Looks like a hosted payment
 * page in the brand's colour, says plainly that it is a demo, and lets the
 * presenter choose what the "gateway" answers. The answer is sent to QSPS as
 * a signed notification; then the browser goes back to the client's return
 * page, exactly as with a real gateway.
 */
export function DemoCheckoutScreen({
	checkout,
	link,
}: {
	checkout: DemoCheckout
	link: DemoCheckoutLink
}) {
	const [busy, setBusy] = useState<DemoCheckoutOutcome | null>(null)
	const [error, setError] = useState<string | null>(null)
	const open = checkout.status === "pending" || checkout.status === "initiated"

	async function choose(outcome: DemoCheckoutOutcome) {
		setBusy(outcome)
		setError(null)
		try {
			const result = await complete(link, outcome)
			window.location.assign(result.redirectUrl)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Something went wrong")
			setBusy(null)
		}
	}

	return (
		<section
			className="bg-card w-full max-w-md overflow-hidden rounded-2xl border shadow-sm"
			aria-labelledby="demo-checkout-title"
		>
			<header className="px-6 py-5 text-white" style={{ backgroundColor: checkout.colorHint }}>
				<p className="text-xs font-semibold tracking-widest uppercase opacity-90">Demo gateway</p>
				<h1 id="demo-checkout-title" className="text-2xl font-bold">
					{checkout.brandName}
				</h1>
			</header>
			<div className="flex flex-col gap-4 p-6">
				<p className="rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
					<DemoMarker className="mr-2" />
					This is a simulated payment page. No real money moves and nothing is charged.
				</p>
				<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
					<dt className="text-muted-foreground">Amount</dt>
					<dd className="text-lg font-semibold">₱{feeInPesos(checkout.amountCentavos)}</dd>
					<dt className="text-muted-foreground">Booking</dt>
					<dd className="font-mono">{checkout.referenceNumber}</dd>
					<dt className="text-muted-foreground">Transaction No.</dt>
					<dd className="font-mono" data-testid="demo-transaction-number">
						{checkout.transactionNumber}
					</dd>
				</dl>

				{open ? (
					<div className="flex flex-col gap-2">
						{CHOICES.map(choice => (
							<Button
								key={choice.outcome}
								type="button"
								variant={choice.variant}
								disabled={busy !== null}
								onClick={() => void choose(choice.outcome)}
							>
								{busy === choice.outcome ? "Sending…" : choice.label}
							</Button>
						))}
					</div>
				) : (
					<div className="flex flex-col gap-2">
						<p role="status" className="text-sm">
							This payment is already {checkout.status}.
						</p>
						<a className="text-primary text-sm underline" href={link.return}>
							Back to QSPS
						</a>
					</div>
				)}
				{error ? (
					<p role="alert" className="text-destructive text-sm">
						{error}
					</p>
				) : null}
			</div>
		</section>
	)
}
