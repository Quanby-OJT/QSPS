"use client"

import { useCallback, useRef, useState } from "react"

import type { KioskPaymentStatusInput } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { DemoMarker } from "@/features/demo/components/demo-banner"
import { fetchKioskReceipt, useKioskPaymentStatusQuery } from "@/features/payments/api/kiosk.hooks"
import { KIOSK_PENDING_KEY, KioskMessage } from "@/features/payments/components/kiosk-screen"
import { loadKioskToken, useIdleReset } from "@/features/payments/lib/kiosk"
import { feeInPesos } from "@/features/services/lib/fee"

function pesos(centavos: number): string {
	return `₱${Number(feeInPesos(centavos)).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

/** The payment this kiosk started, kept for this tab only, if it matches the return link. */
function pendingPayment(paymentId: number | null): KioskPaymentStatusInput | null {
	const deviceToken = loadKioskToken()
	if (!deviceToken || paymentId === null) return null
	try {
		const raw = window.sessionStorage.getItem(KIOSK_PENDING_KEY)
		if (!raw) return null
		const saved = JSON.parse(raw) as {
			paymentId?: unknown
			referenceNumber?: unknown
			birthDate?: unknown
		}
		if (
			saved.paymentId !== paymentId ||
			typeof saved.referenceNumber !== "string" ||
			typeof saved.birthDate !== "string"
		) {
			return null
		}
		return {
			deviceToken,
			paymentId,
			referenceNumber: saved.referenceNumber,
			birthDate: saved.birthDate,
		}
	} catch {
		return null
	}
}

function clearPending(): void {
	try {
		window.sessionStorage.removeItem(KIOSK_PENDING_KEY)
	} catch {
		// Storage is blocked: nothing was kept.
	}
}

/**
 * Open the e-Receipt in a new tab, where the browser's PDF viewer prints it.
 * The tab is opened during the tap (so a popup blocker allows it) and filled
 * once the PDF arrives. A hidden print frame is not used: the web app's
 * Content Security Policy only allows frames from the captcha provider.
 * Returns the tab so the kiosk can close it when the client is done.
 */
async function openReceipt(input: KioskPaymentStatusInput): Promise<Window> {
	const tab = window.open("about:blank", "_blank")
	if (!tab) throw new Error("The receipt tab was blocked")
	tab.opener = null
	try {
		const url = URL.createObjectURL(await fetchKioskReceipt(input))
		tab.location.href = url
		// The tab has loaded it by then; the receipt is not kept in this page.
		setTimeout(() => URL.revokeObjectURL(url), 60_000)
		return tab
	} catch (error) {
		tab.close()
		throw error
	}
}

/**
 * The kiosk's return screen (PAY-9). The provider sends the client back here;
 * nothing changes on return. It polls until the provider's signed notification
 * has been processed, exactly like online payment, then offers the receipt.
 * Two minutes without input, or "Done", clears everything and goes back to
 * the start.
 */
export function KioskReturn({ paymentId }: { paymentId: number | null }) {
	const [input] = useState(() => pendingPayment(paymentId))
	const status = useKioskPaymentStatusQuery(input)
	const [printing, setPrinting] = useState(false)
	const [printError, setPrintError] = useState<string | null>(null)
	const receiptTab = useRef<Window | null>(null)

	// The receipt tab names the client: it is closed with everything else.
	const done = useCallback(() => {
		receiptTab.current?.close()
		receiptTab.current = null
		clearPending()
		window.location.replace("/kiosk")
	}, [])
	useIdleReset(done, true)

	if (!input) {
		return (
			<KioskMessage title="Payment not found">
				This screen has no payment to show. If you paid, your receipt is in your QSPS account, or
				ask BOQ staff at the cashier.
				<Button type="button" className="mt-6 h-16 w-full text-xl" onClick={done}>
					Back to start
				</Button>
			</KioskMessage>
		)
	}

	const data = status.data
	const waiting = !data || data.status === "initiated" || data.status === "pending"
	const paid = data?.status === "succeeded"
	// RON-285: the provider transaction number, shown once there is one.
	const transaction = data?.transactionNumber ? (
		<p className="text-lg">
			Transaction No.{" "}
			<span className="font-mono font-semibold" data-testid="transaction-number">
				{data.transactionNumber}
			</span>
			{data.isSimulated ? <DemoMarker className="ml-2" /> : null}
		</p>
	) : null

	return (
		<div
			className="flex w-full max-w-2xl flex-col gap-6 text-center"
			role="status"
			aria-live="polite"
		>
			{status.isError ? (
				<>
					<h1 className="text-4xl font-bold">We could not check your payment</h1>
					<p className="text-xl">Please ask BOQ staff at the cashier. Do not pay again.</p>
				</>
			) : waiting ? (
				<>
					<h1 className="text-4xl font-bold">Waiting for your payment…</h1>
					<p className="text-xl">
						This updates on its own once the payment provider confirms it. Please do not pay again.
					</p>
				</>
			) : paid ? (
				<>
					<h1 className="text-4xl font-bold">Payment received</h1>
					<p className="text-xl">
						{data.referenceNumber} is now paid: {pesos(data.amountCentavos)}.
						{data.receiptNumber ? ` Receipt ${data.receiptNumber}.` : ""}
					</p>
					{transaction}
					{data.receiptNumber ? (
						<Button
							type="button"
							className="h-20 text-2xl"
							disabled={printing}
							onClick={() => {
								setPrintError(null)
								setPrinting(true)
								openReceipt(input)
									.then(tab => {
										receiptTab.current = tab
									})
									.catch((error: unknown) =>
										setPrintError(
											`The receipt could not be opened (${error instanceof Error ? error.message : "unknown error"}). It is also in your QSPS account.`
										)
									)
									.finally(() => setPrinting(false))
							}}
						>
							{printing ? "Opening your receipt…" : "Print receipt"}
						</Button>
					) : null}
					{data.receiptNumber ? (
						<p className="text-muted-foreground text-lg">
							The receipt opens in a new tab: use its print button. It closes when you tap Done.
						</p>
					) : null}
					{printError ? (
						<p role="alert" className="text-destructive text-lg">
							{printError}
						</p>
					) : null}
				</>
			) : (
				<>
					<h1 className="text-4xl font-bold">
						{data.status === "expired" ? "The payment timed out" : "The payment did not go through"}
					</h1>
					<p className="text-xl">
						Nothing was charged for this attempt. Your booking is still waiting for payment.
					</p>
					{transaction}
					<Button type="button" className="h-20 text-2xl" onClick={done}>
						Try again
					</Button>
				</>
			)}
			<Button type="button" variant="outline" className="h-16 text-xl" onClick={done}>
				Done
			</Button>
		</div>
	)
}
