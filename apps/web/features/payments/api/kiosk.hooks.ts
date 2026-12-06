"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	KioskBookingSchema,
	KioskDeviceListSchema,
	KioskPaymentStatusSchema,
	RegisteredKioskSchema,
	type KioskBooking,
	type KioskBookingProof,
	type KioskCheckout,
	type KioskDevice,
	type KioskDeviceList,
	type KioskDeviceRow,
	type KioskPayInput,
	type KioskPaymentStatus,
	type KioskPaymentStatusInput,
	type RegisteredKiosk,
	type RegisterKioskInput,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

async function readError(response: Response): Promise<ApiError> {
	let message = `Request failed (${response.status})`
	try {
		const body = (await response.json()) as {
			message?: string
			error?: { message?: string }
			data?: { issues?: { message?: string }[] }
		}
		message = body?.data?.issues?.[0]?.message ?? body?.message ?? body?.error?.message ?? message
	} catch {
		// Error bodies may be empty or non-JSON.
	}
	return new ApiError(response.status, message)
}

/**
 * Kiosk calls carry no cookies: the kiosk acts through its device token,
 * never through a signed-in user (PAY-9). POST, so the token and the birth
 * date stay out of URLs.
 */
async function kioskPost<T>(path: string, body: unknown): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		credentials: "omit",
		cache: "no-store",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

/**
 * Kiosk data is never cached between clients: every query below runs with
 * gcTime 0 under the "payments" root, which is not saved to browser storage.
 */
export const kioskKeys = {
	device: (token: string | null) => ["payments", "kiosk", "device", token] as const,
	/** Held in memory only (gcTime 0, never persisted): the proof includes the birth date. */
	status: (input: KioskPaymentStatusInput | null) =>
		["payments", "kiosk", "status", input] as const,
	devices: ["payments", "kiosk-devices"] as const,
}

/** Whether this browser is an active kiosk. A 401 means it is not registered (or was revoked). */
export function useKioskDeviceQuery(deviceToken: string | null) {
	return useQuery({
		queryKey: kioskKeys.device(deviceToken),
		enabled: deviceToken !== null,
		retry: false,
		gcTime: 0,
		queryFn: () => kioskPost<KioskDevice>("/kiosk/device", { deviceToken }),
	})
}

export function useKioskLookupMutation() {
	return useMutation({
		mutationFn: async (proof: KioskBookingProof): Promise<KioskBooking> =>
			KioskBookingSchema.parse(await kioskPost<unknown>("/kiosk/lookup", proof)),
	})
}

export function useKioskPayMutation() {
	return useMutation({
		mutationFn: (input: KioskPayInput) => kioskPost<KioskCheckout>("/kiosk/payments", input),
	})
}

/** Polled by the return screen until the payment leaves `pending`. */
export function useKioskPaymentStatusQuery(input: KioskPaymentStatusInput | null) {
	return useQuery({
		queryKey: kioskKeys.status(input),
		enabled: input !== null,
		gcTime: 0,
		retry: false,
		queryFn: async (): Promise<KioskPaymentStatus> =>
			KioskPaymentStatusSchema.parse(await kioskPost<unknown>("/kiosk/payments/status", input)),
		refetchInterval: query =>
			query.state.data && !["initiated", "pending"].includes(query.state.data.status)
				? false
				: 2000,
	})
}

/** The e-Receipt PDF, fetched with the same proof, for the browser's print dialog. */
export async function fetchKioskReceipt(input: KioskPaymentStatusInput): Promise<Blob> {
	const response = await fetch(`${API_BASE}/kiosk/receipt`, {
		method: "POST",
		credentials: "omit",
		cache: "no-store",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	})
	if (!response.ok) throw await readError(response)
	return response.blob()
}

// Staff: registering and revoking kiosks (settings.payment-channels:manage).

async function staffFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		...init,
	})
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

/** A 4xx answer (no permission) will not change by asking again. */
function retryUnlessClientError(failureCount: number, error: Error): boolean {
	if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
	return failureCount < 2
}

export function useKioskDevicesQuery() {
	return useQuery({
		queryKey: kioskKeys.devices,
		retry: retryUnlessClientError,
		queryFn: async (): Promise<KioskDeviceList> =>
			KioskDeviceListSchema.parse(await staffFetch<unknown>("/settings/kiosks")),
	})
}

export function useRegisterKioskMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: RegisterKioskInput): Promise<RegisteredKiosk> =>
			RegisteredKioskSchema.parse(
				await staffFetch<unknown>("/settings/kiosks", {
					method: "POST",
					body: JSON.stringify(input),
				})
			),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: kioskKeys.devices }),
	})
}

export function useRevokeKioskMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (id: number) =>
			staffFetch<KioskDeviceRow>(`/settings/kiosks/${id}/revoke`, { method: "POST", body: "{}" }),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: kioskKeys.devices }),
	})
}
