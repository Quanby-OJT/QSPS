"use client"

import { WifiOffIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useOnlineStatus } from "@/features/pwa/lib/use-online-status"

export const OFFLINE_PERMISSION_EXPLANATION =
	"Your account does not have permission to work offline (processing.offline:use). Forms are disabled until internet connectivity returns."

/**
 * Visible banner shown across Processing and Walk-in screens whenever
 * connectivity drops (OFF-1).
 */
export function OfflineBanner({ canUseOffline }: { canUseOffline: boolean }) {
	const isOnline = useOnlineStatus()

	if (isOnline) return null

	return (
		<div
			role="alert"
			className="text-foreground flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4"
		>
			<HugeiconsIcon
				icon={WifiOffIcon}
				strokeWidth={2}
				className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400"
			/>
			<div className="flex flex-col gap-1">
				<p className="text-sm font-semibold">You are offline</p>
				{canUseOffline ? (
					<p className="text-muted-foreground text-sm">
						Entries you save are encrypted on this device with a client operation ID and will stay
						in your pending list across browser restarts until connectivity returns.
					</p>
				) : (
					<p className="text-destructive text-sm font-medium">{OFFLINE_PERMISSION_EXPLANATION}</p>
				)}
			</div>
		</div>
	)
}
