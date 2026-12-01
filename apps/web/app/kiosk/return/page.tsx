import { KioskReturnEntry } from "../kiosk-entry"

function readPaymentId(value: string | string[] | undefined): number | null {
	const id = Number(Array.isArray(value) ? value[0] : value)
	return Number.isInteger(id) && id > 0 ? id : null
}

/** PAY-9: where the payment provider sends the kiosk back after checkout. */
export default async function KioskReturnPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
	const { paymentId } = await searchParams
	return <KioskReturnEntry paymentId={readPaymentId(paymentId)} />
}
