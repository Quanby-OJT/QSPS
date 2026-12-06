/**
 * RON-290: previously a sticky header on every web/kiosk page while demo mode
 * was on. Kept as a no-op so callers and imports stay stable; the header is
 * intentionally hidden for the presentation.
 */
export function DemoBanner() {
	return null
}

/** RON-290: the small "Demo" marker beside a simulated channel, payment or receipt. */
export function DemoMarker({ className = "" }: { className?: string }) {
	return (
		<span
			className={`inline-flex items-center rounded border border-amber-500 bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200 ${className}`}
		>
			Demo
		</span>
	)
}
