import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { KIOSK_IDLE_MS, readSetupToken, useIdleReset } from "./kiosk"

const token = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123456"

describe("readSetupToken (PAY-9)", () => {
	it("reads the token from a setup link's fragment", () => {
		expect(readSetupToken(`#setup=${token}`)).toBe(token)
	})

	it("ignores a fragment without a well-formed token", () => {
		expect(readSetupToken("")).toBeNull()
		expect(readSetupToken("#setup=short")).toBeNull()
		expect(readSetupToken(`#other=${token}`)).toBeNull()
	})
})

describe("useIdleReset (PAY-9)", () => {
	beforeEach(() => vi.useFakeTimers())
	afterEach(() => vi.useRealTimers())

	it("waits two minutes by default", () => {
		expect(KIOSK_IDLE_MS).toBe(120_000)
	})

	it("clears after two minutes without input", () => {
		const onIdle = vi.fn()
		renderHook(() => useIdleReset(onIdle, true))

		act(() => void vi.advanceTimersByTime(KIOSK_IDLE_MS - 1))
		expect(onIdle).not.toHaveBeenCalled()
		act(() => void vi.advanceTimersByTime(1))
		expect(onIdle).toHaveBeenCalledTimes(1)
	})

	it("starts the two minutes again on every tap or key", () => {
		const onIdle = vi.fn()
		renderHook(() => useIdleReset(onIdle, true))

		act(() => void vi.advanceTimersByTime(KIOSK_IDLE_MS - 1000))
		act(() => {
			window.dispatchEvent(new Event("pointerdown"))
		})
		act(() => void vi.advanceTimersByTime(KIOSK_IDLE_MS - 1000))
		expect(onIdle).not.toHaveBeenCalled()
		act(() => void vi.advanceTimersByTime(1000))
		expect(onIdle).toHaveBeenCalledTimes(1)
	})

	it("does nothing while disabled", () => {
		const onIdle = vi.fn()
		renderHook(() => useIdleReset(onIdle, false))

		act(() => void vi.advanceTimersByTime(KIOSK_IDLE_MS * 2))
		expect(onIdle).not.toHaveBeenCalled()
	})
})
