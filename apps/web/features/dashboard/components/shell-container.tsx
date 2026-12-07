"use client"

import { usePathname } from "next/navigation"

import { cn } from "@/core/lib/utils"
import { isWideRoute } from "@/features/dashboard/lib/nav-items"

/**
 * UI-3 (A2): the workspace content width. Table and report pages (`wide` on
 * their nav item) get `max-w-[1800px]`; forms and the rest stay narrow.
 */
export function ShellContainer({ children }: { children: React.ReactNode }) {
	const wide = isWideRoute(usePathname())

	return (
		<div
			className={cn(
				"mx-auto w-full flex-1 px-4 py-8 sm:px-6 lg:px-8",
				wide ? "max-w-[1800px]" : "max-w-6xl"
			)}
		>
			<main className="min-w-0">{children}</main>
		</div>
	)
}
