"use client"

import dynamic from "next/dynamic"

/**
 * Client only: the kiosk reads its device token from this browser's storage
 * before anything is shown, so there is nothing useful to render on the server.
 */
export const KioskEntry = dynamic(
	() => import("@/features/payments/components/kiosk-screen").then(module => module.KioskScreen),
	{ ssr: false }
)

export const KioskReturnEntry = dynamic(
	() => import("@/features/payments/components/kiosk-return").then(module => module.KioskReturn),
	{ ssr: false }
)
