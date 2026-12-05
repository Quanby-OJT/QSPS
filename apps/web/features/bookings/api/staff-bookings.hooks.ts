"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	StaffBooking,
	StaffOverrideInput,
	StaffRescheduleInput,
	StaffSlot,
} from "@repo/contracts"

import { readError } from "@/features/bookings/api/bookings.hooks"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/**
 * BKG-8 queries. The "staff-bookings" root is never written to browser
 * storage (NON_PERSISTED_QUERY_ROOTS): a Booking carries a client's details.
 */
export const staffBookingKeys = {
	all: ["staff-bookings"] as const,
	lookup: (referenceNumber: string) => ["staff-bookings", "lookup", referenceNumber] as const,
	slots: (bookingId: number, bookingItemId: number, date: string) =>
		["staff-bookings", "slots", bookingId, bookingItemId, date] as const,
}

type StaffBookingJson = Omit<
	StaffBooking,
	"holdExpiresAt" | "cancelledAt" | "createdAt" | "items"
> & {
	holdExpiresAt: string | null
	cancelledAt: string | null
	createdAt: string
	items: (Omit<StaffBooking["items"][number], "startsAt" | "endsAt"> & {
		startsAt: string
		endsAt: string
	})[]
}

type StaffSlotJson = Omit<StaffSlot, "startsAt" | "endsAt"> & { startsAt: string; endsAt: string }

export function toStaffBooking(booking: StaffBookingJson): StaffBooking {
	return {
		...booking,
		holdExpiresAt: booking.holdExpiresAt ? new Date(booking.holdExpiresAt) : null,
		cancelledAt: booking.cancelledAt ? new Date(booking.cancelledAt) : null,
		createdAt: new Date(booking.createdAt),
		items: booking.items.map(item => ({
			...item,
			startsAt: new Date(item.startsAt),
			endsAt: new Date(item.endsAt),
		})),
	}
}

async function getJson<T>(path: string): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, { credentials: "include" })
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

async function postBooking(
	path: string,
	body: unknown,
	idempotencyKey: string
): Promise<StaffBooking> {
	const response = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
		body: JSON.stringify(body),
	})
	if (!response.ok) throw await readError(response)
	return toStaffBooking((await response.json()) as StaffBookingJson)
}

/** The Booking with this Reference Number, inside the caller's Scope. Null asks nothing. */
export function useStaffBookingLookupQuery(referenceNumber: string | null) {
	return useQuery({
		queryKey: staffBookingKeys.lookup(referenceNumber ?? ""),
		enabled: referenceNumber !== null,
		queryFn: async () =>
			toStaffBooking(
				await getJson<StaffBookingJson>(
					`/staff/bookings?referenceNumber=${encodeURIComponent(referenceNumber ?? "")}`
				)
			),
		staleTime: 0,
		refetchOnMount: "always",
		retry: false,
	})
}

/** The item's slots on one Manila date. Null date asks nothing. */
export function useStaffRescheduleSlotsQuery(
	bookingId: number,
	bookingItemId: number,
	date: string | null
) {
	return useQuery({
		queryKey: staffBookingKeys.slots(bookingId, bookingItemId, date ?? ""),
		enabled: date !== null,
		queryFn: async (): Promise<StaffSlot[]> => {
			const rows = await getJson<StaffSlotJson[]>(
				`/staff/bookings/${String(bookingId)}/items/${String(bookingItemId)}/slots?date=${encodeURIComponent(date ?? "")}`
			)
			return rows.map(slot => ({
				...slot,
				startsAt: new Date(slot.startsAt),
				endsAt: new Date(slot.endsAt),
			}))
		},
		staleTime: 0,
		refetchOnMount: "always",
	})
}

type WithKey<T> = T & { idempotencyKey: string }

/** After any change: show the new Booking, and slot availability anywhere is out of date. */
function useOnChanged() {
	const queryClient = useQueryClient()
	return (booking: StaffBooking) => {
		queryClient.setQueryData(staffBookingKeys.lookup(booking.referenceNumber), booking)
		void queryClient.invalidateQueries({ queryKey: ["staff-bookings", "slots"] })
		void queryClient.invalidateQueries({ queryKey: ["schedules"] })
	}
}

export function useStaffRescheduleMutation() {
	const onChanged = useOnChanged()
	return useMutation({
		mutationFn: ({ idempotencyKey, ...input }: WithKey<StaffRescheduleInput>) =>
			postBooking(
				`/staff/bookings/${String(input.bookingId)}/items/${String(input.bookingItemId)}/reschedule`,
				{ scheduleSlotId: input.scheduleSlotId, reason: input.reason },
				idempotencyKey
			),
		onSuccess: onChanged,
	})
}

export function useReinstateBookingMutation() {
	const onChanged = useOnChanged()
	return useMutation({
		mutationFn: ({ idempotencyKey, ...input }: WithKey<StaffOverrideInput>) =>
			postBooking(
				`/staff/bookings/${String(input.bookingId)}/reinstate`,
				{ reason: input.reason },
				idempotencyKey
			),
		onSuccess: onChanged,
	})
}

export function useOverrideCancelMutation() {
	const onChanged = useOnChanged()
	return useMutation({
		mutationFn: ({ idempotencyKey, ...input }: WithKey<StaffOverrideInput>) =>
			postBooking(
				`/staff/bookings/${String(input.bookingId)}/cancel`,
				{ reason: input.reason },
				idempotencyKey
			),
		onSuccess: onChanged,
	})
}

/** RON-292 (R210): mark a Booking still waiting for payment as paid by hand (manual payment). */
export function useMarkPaidMutation() {
	const onChanged = useOnChanged()
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: ({ idempotencyKey, ...input }: WithKey<StaffOverrideInput>) =>
			postBooking(
				`/staff/bookings/${String(input.bookingId)}/mark-paid`,
				{ reason: input.reason },
				idempotencyKey
			),
		onSuccess: booking => {
			onChanged(booking)
			// A new payment and receipt exist: payment lists and reports are out of date.
			void queryClient.invalidateQueries({ queryKey: ["payments"] })
			void queryClient.invalidateQueries({ queryKey: ["reports"] })
		},
	})
}
