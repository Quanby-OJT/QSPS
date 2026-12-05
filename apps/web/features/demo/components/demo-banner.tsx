"use client"

import { useDemoModeQuery } from "@/features/demo/api/demo-mode.hooks"

/**
 * RON-290: the banner every web and kiosk screen shows while the API runs in
 * demo mode, so nobody mistakes simulated payments for real ones. Renders
 * nothing while demo mode is off or unknown.
 */
export function DemoBanner() {
	const demo = useDemoModeQuery()
	if (!demo.data?.demoMode) return null

	return (
		<div
			role="status"
			aria-live="polite"
			data-testid="demo-banner"
			className="sticky top-0 z-50 w-full bg-amber-400 px-4 py-1.5 text-center text-sm font-semibold text-amber-950"
		>
			{demo.data.demoBannerText ?? "DEMO MODE"}
		</div>
	)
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
