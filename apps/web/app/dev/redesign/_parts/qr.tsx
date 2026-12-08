"use client"

import { useSyncExternalStore } from "react"
import { QRCodeSVG } from "qrcode.react"

const SAMPLE_PATH = "/dev/redesign/verify-sample"
const noop = () => () => {}

/** A real, scannable QR code. It only ever points at the sample verification page, never a real document. */
export function SampleQr({ size = 96 }: { size?: number }) {
	const origin = useSyncExternalStore(noop, () => window.location.origin, () => "")

	return (
		<QRCodeSVG
			value={`${origin}${SAMPLE_PATH}`}
			size={size}
			level="M"
			bgColor="#ffffff"
			fgColor="#0A2540"
			marginSize={1}
			title="QR code for the sample verification page"
		/>
	)
}

/** A QR for any sample value. Only used where the page says it is a sample. */
export function PlainQr({ value, size = 160 }: { value: string; size?: number }) {
	return <QRCodeSVG value={value} size={size} level="M" bgColor="#ffffff" fgColor="#0A2540" marginSize={1} title="Sample QR code" />
}
