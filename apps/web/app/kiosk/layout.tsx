import type { Metadata } from "next"

export const metadata: Metadata = {
	title: "Payment kiosk",
	robots: { index: false, follow: false },
}

/**
 * The self-service payment kiosk (PAY-9): full screen, no site header or
 * navigation, nothing to wander off to. No user session; the kiosk acts
 * through its registered device token.
 */
export default function KioskLayout({ children }: { children: React.ReactNode }) {
	return (
		<main className="bg-background flex min-h-dvh items-center justify-center p-6 sm:p-10">
			{children}
		</main>
	)
}
