"use client"

import { useCallback, useState, type FormEvent } from "react"
import { toast } from "sonner"

import type { KioskBooking, KioskBookingProof } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { ApiError } from "@/core/lib/api-error"
import { formatReferenceInput } from "@/core/lib/reference-number"
import {
	useKioskDeviceQuery,
	useKioskLookupMutation,
	useKioskPayMutation,
} from "@/features/payments/api/kiosk.hooks"
import { ChannelBrand } from "@/features/payments/components/channel-brand"
import { QrCameraScanner } from "@/features/payments/components/qr-camera-scanner"
import {
	loadKioskToken,
	readSetupToken,
	saveKioskToken,
	useIdleReset,
} from "@/features/payments/lib/kiosk"
import { feeInPesos } from "@/features/services/lib/fee"

/** Where the return screen finds the payment it is waiting for. Cleared on reset. */
export const KIOSK_PENDING_KEY = "qsps.kiosk.pendingPayment"

function pesos(centavos: number): string {
	return `₱${Number(feeInPesos(centavos)).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

const SCHEDULE = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

/**
 * Reads the device token once, on the client: from a setup link's fragment
 * (saved, then removed from the address bar) or from this browser's storage.
 */
function initialToken(): string | null {
	const setup = readSetupToken(window.location.hash)
	if (setup) {
		saveKioskToken(setup)
		window.history.replaceState(null, "", window.location.pathname)
	}
	return loadKioskToken()
}

/**
 * The self-service payment kiosk (PAY-9). Large touch targets, one step at a
 * time: find the unpaid booking (scan its QR or type the Reference Number,
 * then the birth date), choose an e-wallet or card channel, pay. Two minutes
 * without input clears everything and returns to the start. A browser that
 * is not a registered kiosk is refused.
 */
export function KioskScreen() {
	const [deviceToken] = useState(initialToken)
	const device = useKioskDeviceQuery(deviceToken)

	if (deviceToken === null || device.error) {
		const revoked = device.error instanceof ApiError && device.error.status === 401
		return (
			<KioskMessage title="This device is not a kiosk">
				{revoked || deviceToken === null
					? "This browser is not registered as a QSPS payment kiosk, so it cannot take payments. Ask BOQ staff to register it."
					: "The kiosk could not reach QSPS. Please ask BOQ staff for help."}
			</KioskMessage>
		)
	}
	if (device.isPending) {
		return <KioskMessage title="Starting the kiosk…">One moment.</KioskMessage>
	}
	return (
		<KioskFlow
			deviceToken={deviceToken}
			kioskName={device.data.name}
			locationName={device.data.locationName}
		/>
	)
}

function KioskFlow({
	deviceToken,
	kioskName,
	locationName,
}: {
	deviceToken: string
	kioskName: string
	locationName: string
}) {
	const lookup = useKioskLookupMutation()
	const pay = useKioskPayMutation()
	const [reference, setReference] = useState("")
	const [birthDate, setBirthDate] = useState("")
	const [scanning, setScanning] = useState(false)
	const [booking, setBooking] = useState<KioskBooking | null>(null)
	const [error, setError] = useState<string | null>(null)

	const reset = useCallback(() => {
		setReference("")
		setBirthDate("")
		setScanning(false)
		setBooking(null)
		setError(null)
		lookup.reset()
		pay.reset()
	}, [lookup, pay])

	const hasClientData =
		reference !== "" || birthDate !== "" || booking !== null || scanning || error !== null
	useIdleReset(reset, hasClientData)

	const proof: KioskBookingProof = { deviceToken, referenceNumber: reference, birthDate }

	async function find(event: FormEvent) {
		event.preventDefault()
		setError(null)
		try {
			setBooking(await lookup.mutateAsync(proof))
		} catch (caught) {
			setError(
				caught instanceof ApiError && caught.status === 429
					? "Too many tries. Please wait a minute, or ask BOQ staff for help."
					: caught instanceof Error
						? caught.message
						: "Something went wrong"
			)
		}
	}

	async function payWith(channelCode: string) {
		setError(null)
		try {
			const checkout = await pay.mutateAsync({ ...proof, channelCode })
			try {
				window.sessionStorage.setItem(
					KIOSK_PENDING_KEY,
					JSON.stringify({ paymentId: checkout.paymentId, referenceNumber: reference, birthDate })
				)
			} catch {
				// Without storage the return screen asks the client to see the cashier.
			}
			window.location.assign(checkout.checkoutUrl)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "The payment could not be started")
			toast.error("The payment could not be started")
		}
	}

	return (
		<div className="flex w-full max-w-3xl flex-col gap-8">
			<header className="flex flex-col gap-1">
				<p className="text-muted-foreground text-lg">
					{kioskName} · {locationName}
				</p>
				<h1 className="text-4xl font-bold">Pay your booking</h1>
			</header>

			{booking ? (
				<section
					className="bg-card flex flex-col gap-6 rounded-2xl border p-6"
					aria-label="Your booking"
				>
					<div className="flex flex-col gap-1">
						<span className="font-mono text-2xl font-semibold">{booking.referenceNumber}</span>
						<span className="text-muted-foreground text-lg">{booking.clientName}</span>
					</div>
					<ul className="flex flex-col gap-3 text-lg">
						{booking.items.map((item, index) => (
							<li key={index} className="flex flex-wrap justify-between gap-2 border-b pb-3">
								<span>
									<span className="font-semibold">{item.serviceName}</span>
									<span className="text-muted-foreground block text-base">
										{item.locationName} · {SCHEDULE.format(item.startsAt)}
									</span>
								</span>
								<span className="font-semibold">{pesos(item.feeCentavos)}</span>
							</li>
						))}
					</ul>
					<p className="flex justify-between text-xl">
						<span>Service fees</span>
						<span className="font-bold">{pesos(booking.subtotalCentavos)}</span>
					</p>

					<div className="flex flex-col gap-3">
						<h2 className="text-2xl font-semibold">Choose how to pay</h2>
						{booking.channels.length === 0 ? (
							<p className="text-lg">
								No e-wallet or card payment is available right now. Please pay at the cashier.
							</p>
						) : (
							booking.channels.map(channel => (
								<Button
									key={channel.code}
									type="button"
									className="h-auto min-h-20 justify-between px-6 py-4 text-xl"
									disabled={pay.isPending}
									onClick={() => void payWith(channel.code)}
								>
									<span className="flex items-center gap-3">
										{channel.name}
										<ChannelBrand
											brand={channel.brand}
											colorHint={channel.colorHint}
											isSimulated={channel.isSimulated}
										/>
									</span>
									<span className="text-right">
										<span className="block font-bold">Pay {pesos(channel.totalCentavos)}</span>
										<span className="block text-base font-normal">
											includes {pesos(channel.convenienceFeeCentavos)} fee
										</span>
									</span>
								</Button>
							))
						)}
					</div>
					{error ? (
						<p role="alert" className="text-destructive text-lg">
							{error}
						</p>
					) : null}
					<Button type="button" variant="outline" className="h-16 text-xl" onClick={reset}>
						Cancel
					</Button>
				</section>
			) : (
				<form
					onSubmit={find}
					className="bg-card flex flex-col gap-6 rounded-2xl border p-6"
					aria-label="Find your booking"
				>
					{scanning ? (
						<QrCameraScanner
							onScan={value => {
								setReference(formatReferenceInput(value))
								setScanning(false)
							}}
							onClose={() => setScanning(false)}
						/>
					) : (
						<Button
							type="button"
							variant="outline"
							className="h-20 text-2xl"
							onClick={() => setScanning(true)}
						>
							Scan your booking QR code
						</Button>
					)}
					<div className="flex flex-col gap-2">
						<Label htmlFor="kiosk-reference" className="text-xl">
							Reference Number
						</Label>
						<Input
							id="kiosk-reference"
							value={reference}
							onChange={event => setReference(formatReferenceInput(event.target.value))}
							placeholder="QSPS-261201-AB12CD"
							autoComplete="off"
							autoCapitalize="characters"
							className="h-16 font-mono text-2xl"
						/>
					</div>
					<div className="flex flex-col gap-2">
						<Label htmlFor="kiosk-birth-date" className="text-xl">
							Your birth date
						</Label>
						<Input
							id="kiosk-birth-date"
							type="date"
							value={birthDate}
							onChange={event => setBirthDate(event.target.value)}
							autoComplete="off"
							className="h-16 text-2xl"
						/>
					</div>
					{error ? (
						<p role="alert" className="text-destructive text-lg">
							{error}
						</p>
					) : null}
					<Button
						type="submit"
						className="h-20 text-2xl"
						disabled={lookup.isPending || reference.trim() === "" || birthDate === ""}
					>
						{lookup.isPending ? "Finding your booking…" : "Find my booking"}
					</Button>
					{hasClientData ? (
						<Button type="button" variant="outline" className="h-16 text-xl" onClick={reset}>
							Start over
						</Button>
					) : null}
				</form>
			)}
			<p className="text-muted-foreground text-base">
				For your privacy, this screen clears itself after two minutes without a tap. Cash payments
				are made at the BOQ cashier.
			</p>
		</div>
	)
}

export function KioskMessage({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<div className="flex w-full max-w-2xl flex-col gap-4 text-center" role="status">
			<h1 className="text-4xl font-bold">{title}</h1>
			<p className="text-xl">{children}</p>
		</div>
	)
}
