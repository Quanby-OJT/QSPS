import { KioskEntry } from "./kiosk-entry"

/** PAY-9: the kiosk's start screen. Refused on a browser that is not a registered kiosk. */
export default function KioskPage() {
	return <KioskEntry />
}
