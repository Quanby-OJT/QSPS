"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	Booking,
	BookingForm,
	CreateVipBookingInput,
	PolicyDocumentSummary,
	VipOptions,
	VipSlots,
	WalkInClient,
} from "@repo/contracts"

import { env } from "@/env"
import { readError, toBooking, type BookingJson } from "@/features/bookings/api/bookings.hooks"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** Where staff upload a file answer for a VIP booking (BKG-7). */
export const VIP_FORM_UPLOAD_PATH = "/vip/form-uploads"

/**
 * BKG-7 queries. The "vip" root is never written to browser storage
 * (NON_PERSISTED_QUERY_ROOTS): lookups carry other people's personal data.
 */
export const vipKeys = {
	all: ["vip"] as const,
	clients: (query: string) => ["vip", "clients", query] as const,
	options: ["vip", "options"] as const,
	slots: (serviceId: number, locationId: number, date: string) =>
		["vip", "slots", serviceId, locationId, date] as const,
	policies: (serviceId: number) => ["vip", "policies", serviceId] as const,
	form: (serviceId: number) => ["vip", "form", serviceId] as const,
}

async function getJson<T>(path: string): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, { credentials: "include" })
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

/** Existing client accounts with exactly this email or mobile number. Null asks nothing. */
export function useVipClientLookupQuery(query: string | null) {
	return useQuery({
		queryKey: vipKeys.clients(query ?? ""),
		enabled: query !== null,
		queryFn: () => getJson<WalkInClient[]>(`/vip/clients?query=${encodeURIComponent(query ?? "")}`),
		staleTime: 0,
	})
}

/**
 * RON-302: the Locations and Services inside the caller's Scope, each
 * Location with the Service Categories allowed there (null for all). Dates
 * stay as the API sends them; the page only shows names and fees.
 */
export function useVipOptionsQuery() {
	return useQuery({
		queryKey: vipKeys.options,
		queryFn: () => getJson<VipOptions>("/vip/options"),
		staleTime: 60_000,
	})
}

type VipSlotsJson = Omit<VipSlots, "slots"> & {
	slots: (Omit<VipSlots["slots"][number], "startsAt" | "endsAt"> & {
		startsAt: string
		endsAt: string
	})[]
}

/** A Service's slots at a Location on one date, full ones included. */
export function useVipSlotsQuery(
	serviceId: number | null,
	locationId: number | null,
	date: string | null
) {
	const enabled = serviceId !== null && locationId !== null && date !== null
	return useQuery({
		queryKey: vipKeys.slots(serviceId ?? 0, locationId ?? 0, date ?? ""),
		enabled,
		queryFn: async (): Promise<VipSlots> => {
			const body = await getJson<VipSlotsJson>(
				`/vip/slots?serviceId=${String(serviceId)}&locationId=${String(locationId)}&date=${encodeURIComponent(date ?? "")}`
			)
			return {
				...body,
				slots: body.slots.map(slot => ({
					...slot,
					startsAt: new Date(slot.startsAt),
					endsAt: new Date(slot.endsAt),
				})),
			}
		},
		staleTime: 0,
		refetchOnMount: "always",
	})
}

export function useVipPoliciesQuery(serviceId: number | null) {
	return useQuery({
		queryKey: vipKeys.policies(serviceId ?? 0),
		enabled: serviceId !== null,
		queryFn: () => getJson<PolicyDocumentSummary[]>(`/vip/policies?serviceId=${String(serviceId)}`),
		staleTime: 0,
		refetchOnMount: "always",
	})
}

export function useVipFormQuery(serviceId: number | null) {
	return useQuery({
		queryKey: vipKeys.form(serviceId ?? 0),
		enabled: serviceId !== null,
		queryFn: () => getJson<BookingForm | null>(`/vip/form?serviceId=${String(serviceId)}`),
		staleTime: 0,
		refetchOnMount: "always",
	})
}

/**
 * Create the VIP booking. Refusals arrive as the booking errors
 * (`BookingCheckoutError` for a slot, `BookingFormError` for answers) or
 * `ApiError` (for example the daily limit).
 */
export function useCreateVipBookingMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({
			idempotencyKey,
			...input
		}: CreateVipBookingInput & { idempotencyKey: string }): Promise<Booking> => {
			const response = await fetch(`${API_BASE}/vip/bookings`, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
				body: JSON.stringify(input),
			})
			if (!response.ok) throw await readError(response)
			return toBooking((await response.json()) as BookingJson)
		},
		// A place was taken: availability shown anywhere is out of date.
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["schedules"] })
			void queryClient.invalidateQueries({ queryKey: vipKeys.all })
		},
	})
}
