"use client"

import { useState } from "react"

import { Button } from "@/core/components/ui/button"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"
import {
	announcementMediaUrl,
	useActiveAnnouncementQuery,
} from "@/features/announcements/api/announcements.hooks"
import { AnnouncementMedia } from "@/features/announcements/components/announcement-media"

/** Which Announcement this tab already continued past, so a refresh does not show it again. */
const DISMISSED_KEY = "qsps.announcement.dismissed"

function readDismissed(): number | null {
	if (typeof window === "undefined") return null
	try {
		const value = window.sessionStorage.getItem(DISMISSED_KEY)
		return value ? Number(value) : null
	} catch {
		return null
	}
}

function rememberDismissed(id: number) {
	try {
		window.sessionStorage.setItem(DISMISSED_KEY, String(id))
	} catch {
		// Storage blocked: the screen is skipped on this page only, as before.
	}
}

/**
 * AUTH-4 (TOR VIII.2): the Gender and Development flash screen. When an
 * Announcement is showing, it comes first, with a button to continue to the
 * sign-in form. With none, or when it cannot be loaded, the form shows at once.
 * Once continued, it stays skipped in this browser tab (refresh, register,
 * forgot password); a new visit or a new Announcement shows it again.
 */
export function AnnouncementGate({ children }: { children: React.ReactNode }) {
	const hydrated = useHydrated()
	const query = useActiveAnnouncementQuery()
	const [dismissedId, setDismissedId] = useState<number | null>(readDismissed)

	if (!hydrated || query.isPending) {
		return (
			<div className="w-full" role="status" aria-label="Loading">
				<Skeleton className="h-72 w-full rounded-xl" />
			</div>
		)
	}

	const announcement = query.data
	if (query.isError || !announcement || dismissedId === announcement.id) return <>{children}</>

	return (
		<section
			aria-labelledby="gad-announcement-title"
			className="bg-card w-full rounded-xl border p-4 shadow-sm sm:p-6"
		>
			<div className="bg-gold mb-2 h-1 w-10 rounded-full" />
			<p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
				Gender and Development
			</p>
			<h1 id="gad-announcement-title" className="mt-1 text-xl font-extrabold tracking-tight">
				{announcement.title}
			</h1>
			<div className="bg-muted mt-4 overflow-hidden rounded-lg">
				<AnnouncementMedia
					src={announcementMediaUrl(announcement.mediaPath)}
					mediaType={announcement.mediaType}
					title={announcement.title}
					autoPlay
				/>
			</div>
			<Button
				type="button"
				className="mt-4 h-11 w-full text-base"
				onClick={() => {
					rememberDismissed(announcement.id)
					setDismissedId(announcement.id)
				}}
			>
				Continue to sign in
			</Button>
		</section>
	)
}
