"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	BookingForm,
	ExpediteDates,
	ExpediteQueueRequest,
	ExpediteRequest,
	ExpediteSettings,
	ExpediteSlot,
	PolicyDocumentSummary,
	RequestExpediteInput,
	StaffExpediteRequest,
} from "@repo/contracts"

import { readError } from "@/features/bookings/api/bookings.hooks"
import { expediteQueueSearch } from "@/features/bookings/lib/expedite"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** Where the client uploads the travel document and file answers (BKG-6). */
export const EXPEDITE_UPLOAD_PATH = "/expedite/uploads"

/**
 * BKG-6 queries. The "expedite" root is never written to browser storage
 * (NON_PERSISTED_QUERY_ROOTS): requests carry travel reasons and, for staff,
 * other clients' names and contact details.
 */
export const expediteKeys = {
	all: ["expedite"] as const,
	settings: ["expedite", "settings"] as const,
	mine: ["expedite", "mine"] as const,
	policies: (serviceId: number) => ["expedite", "policies", serviceId] as const,
	form: (serviceId: number) => ["expedite", "form", serviceId] as const,
	queue: (filter: ExpediteQueueRequest) => ["expedite", "queue", filter] as const,
	dates: (serviceId: number, locationId: number, month: string) =>
		["expedite", "dates", serviceId, locationId, month] as const,
	slots: (bookingId: number, date: string) => ["expedite", "slots", bookingId, date] as const,
}

/** The travel document link staff open; the API checks permission and Scope. */
export function expediteDocumentUrl(bookingId: number): string {
	return `${API_BASE}/expedite/queue/${bookingId}/document`
}

async function getJson<T>(path: string): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, { credentials: "include" })
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

async function postJson<T>(path: string, body: unknown, idempotencyKey: string): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
		body: JSON.stringify(body),
	})
	if (!response.ok) throw await readError(response)
	return (await response.json()) as T
}

/** JSON turns dates into text; this is a request as it arrives. */
type ExpediteRequestJson = Omit<
	ExpediteRequest,
	"createdAt" | "decidedAt" | "holdExpiresAt" | "assignedSlot"
> & {
	createdAt: string
	decidedAt: string | null
	holdExpiresAt: string | null
	assignedSlot: { scheduleSlotId: number; startsAt: string; endsAt: string } | null
}

type StaffExpediteRequestJson = ExpediteRequestJson &
	Pick<
		StaffExpediteRequest,
		"clientName" | "clientEmail" | "clientMobile" | "hasTravelDocument" | "decidedByName"
	>

type ExpediteSlotJson = Omit<ExpediteSlot, "startsAt" | "endsAt"> & {
	startsAt: string
	endsAt: string
}

export function toExpediteRequest(json: ExpediteRequestJson): ExpediteRequest {
	return {
		bookingId: json.bookingId,
		referenceNumber: json.referenceNumber,
		status: json.status,
		serviceId: json.serviceId,
		serviceName: json.serviceName,
		locationId: json.locationId,
		locationName: json.locationName,
		requestedDate: json.requestedDate,
		reason: json.reason,
		travelDocumentName: json.travelDocumentName,
		feeCentavos: json.feeCentavos,
		createdAt: new Date(json.createdAt),
		decidedAt: json.decidedAt ? new Date(json.decidedAt) : null,
		rejectionReason: json.rejectionReason,
		holdExpiresAt: json.holdExpiresAt ? new Date(json.holdExpiresAt) : null,
		assignedSlot: json.assignedSlot
			? {
					scheduleSlotId: json.assignedSlot.scheduleSlotId,
					startsAt: new Date(json.assignedSlot.startsAt),
					endsAt: new Date(json.assignedSlot.endsAt),
				}
			: null,
	}
}

function toStaffRequest(json: StaffExpediteRequestJson): StaffExpediteRequest {
	return {
		...toExpediteRequest(json),
		clientName: json.clientName,
		clientEmail: json.clientEmail,
		clientMobile: json.clientMobile,
		hasTravelDocument: json.hasTravelDocument,
		decidedByName: json.decidedByName,
	}
}

/** Whether expedite requests are open (Policy booking.expedite_enabled). */
export function useExpediteSettingsQuery() {
	return useQuery({
		queryKey: expediteKeys.settings,
		queryFn: () => getJson<ExpediteSettings>("/expedite/settings"),
	})
}

/**
 * RON-297: which dates of a month can be requested for a Service at a
 * Location (the one expedite date rule, applied by the API). Null asks nothing.
 */
export function useExpediteDatesQuery(
	serviceId: number | null,
	locationId: number | null,
	month: string
) {
	return useQuery({
		queryKey: expediteKeys.dates(serviceId ?? 0, locationId ?? 0, month),
		enabled: serviceId !== null && locationId !== null,
		queryFn: () =>
			getJson<ExpediteDates>(
				`/expedite/dates?${new URLSearchParams({
					serviceId: String(serviceId),
					locationId: String(locationId),
					month,
				}).toString()}`
			),
		staleTime: 0,
		refetchOnMount: "always",
	})
}

/** The client's own requests, newest first. */
export function useMyExpediteRequestsQuery() {
	return useQuery({
		queryKey: expediteKeys.mine,
		queryFn: async () =>
			(await getJson<ExpediteRequestJson[]>("/expedite/requests")).map(toExpediteRequest),
		refetchOnMount: "always",
	})
}

export function useExpeditePoliciesQuery(serviceId: number | null) {
	return useQuery({
		queryKey: expediteKeys.policies(serviceId ?? 0),
		enabled: serviceId !== null,
		queryFn: () =>
			getJson<PolicyDocumentSummary[]>(`/expedite/policies?serviceId=${String(serviceId)}`),
		staleTime: 0,
		refetchOnMount: "always",
	})
}

export function useExpediteFormQuery(serviceId: number | null) {
	return useQuery({
		queryKey: expediteKeys.form(serviceId ?? 0),
		enabled: serviceId !== null,
		queryFn: () => getJson<BookingForm | null>(`/expedite/form?serviceId=${String(serviceId)}`),
		staleTime: 0,
		refetchOnMount: "always",
	})
}

/** Send the request. Refusals arrive as `BookingFormError` (answers) or `ApiError`. */
export function useRequestExpediteMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({
			idempotencyKey,
			...input
		}: RequestExpediteInput & { idempotencyKey: string }) =>
			toExpediteRequest(
				await postJson<ExpediteRequestJson>("/expedite/requests", input, idempotencyKey)
			),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: expediteKeys.all }),
	})
}

/** Staff: requests inside the caller's Scope, by status, Service, Location and requested date. */
export function useExpediteQueueQuery(filter: ExpediteQueueRequest) {
	return useQuery({
		queryKey: expediteKeys.queue(filter),
		queryFn: async () =>
			(
				await getJson<StaffExpediteRequestJson[]>(`/expedite/queue?${expediteQueueSearch(filter)}`)
			).map(toStaffRequest),
		staleTime: 0,
		refetchOnMount: "always",
	})
}

/** Staff: the request's slots on one date. Null asks nothing. */
export function useExpediteSlotsQuery(bookingId: number | null, date: string | null) {
	return useQuery({
		queryKey: expediteKeys.slots(bookingId ?? 0, date ?? ""),
		enabled: bookingId !== null && date !== null,
		queryFn: async (): Promise<ExpediteSlot[]> =>
			(
				await getJson<ExpediteSlotJson[]>(
					`/expedite/queue/${String(bookingId)}/slots?date=${encodeURIComponent(date ?? "")}`
				)
			).map(slot => ({
				...slot,
				startsAt: new Date(slot.startsAt),
				endsAt: new Date(slot.endsAt),
			})),
		staleTime: 0,
		refetchOnMount: "always",
	})
}

function useStaffDecision<Input extends { bookingId: number }>(action: "approve" | "reject") {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({
			idempotencyKey,
			bookingId,
			...body
		}: Input & { idempotencyKey: string }) =>
			toStaffRequest(
				await postJson<StaffExpediteRequestJson>(
					`/expedite/queue/${String(bookingId)}/${action}`,
					body,
					idempotencyKey
				)
			),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: expediteKeys.all })
			// Approving takes a place: availability shown anywhere is out of date.
			if (action === "approve") void queryClient.invalidateQueries({ queryKey: ["schedules"] })
		},
	})
}

export function useApproveExpediteMutation() {
	return useStaffDecision<{ bookingId: number; scheduleSlotId: number }>("approve")
}

export function useRejectExpediteMutation() {
	return useStaffDecision<{ bookingId: number; reason: string }>("reject")
}
