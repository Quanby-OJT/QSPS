"use client"

import { useEffect, useRef } from "react"

/**
 * Kiosk mode helpers (PAY-9). The kiosk keeps only its device token in the
 * browser; client data lives in component state and is dropped on reset.
 */

/** Two minutes without input clears the screen (TOR: a shared public device). */
export const KIOSK_IDLE_MS = 2 * 60 * 1000

const TOKEN_KEY = "qsps.kiosk.deviceToken"
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

/**
 * The token from a setup link, `/kiosk#setup=<token>`. A fragment never
 * reaches the server or its logs. Null when the link carries none.
 */
export function readSetupToken(hash: string): string | null {
	const token = new URLSearchParams(hash.replace(/^#/, "")).get("setup")
	return token && TOKEN_PATTERN.test(token) ? token : null
}

/** The device token this browser was registered with, or null. Storage may be blocked. */
export function loadKioskToken(): string | null {
	try {
		const token = window.localStorage.getItem(TOKEN_KEY)
		return token && TOKEN_PATTERN.test(token) ? token : null
	} catch {
		return null
	}
}

export function saveKioskToken(token: string): boolean {
	try {
		window.localStorage.setItem(TOKEN_KEY, token)
		return true
	} catch {
		return false
	}
}

export function forgetKioskToken(): void {
	try {
		window.localStorage.removeItem(TOKEN_KEY)
	} catch {
		// Nothing stored, or storage is blocked: either way there is no token.
	}
}

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel"] as const

/**
 * Calls `onIdle` after `timeoutMs` without a tap, key or scroll, and again
 * after every later quiet period. Only while `enabled`: the start screen has
 * nothing to clear.
 */
export function useIdleReset(
	onIdle: () => void,
	enabled: boolean,
	timeoutMs = KIOSK_IDLE_MS
): void {
	const callback = useRef(onIdle)
	useEffect(() => {
		callback.current = onIdle
	}, [onIdle])

	useEffect(() => {
		if (!enabled) return
		let timer = setTimeout(() => callback.current(), timeoutMs)
		const restart = () => {
			clearTimeout(timer)
			timer = setTimeout(() => callback.current(), timeoutMs)
		}
		for (const event of ACTIVITY_EVENTS) window.addEventListener(event, restart, { passive: true })
		return () => {
			clearTimeout(timer)
			for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, restart)
		}
	}, [enabled, timeoutMs])
}
