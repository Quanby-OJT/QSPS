import type { Metadata } from "next"

import { KioskDevicesView } from "@/features/payments/components/kiosk-devices-view"

export const metadata: Metadata = {
	title: "Kiosks",
}

/** PAY-9: register and revoke self-service payment kiosks. */
export default function KiosksPage() {
	return <KioskDevicesView />
}
