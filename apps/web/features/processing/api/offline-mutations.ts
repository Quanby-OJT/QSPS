"use client"

import type { QueryClient } from "@tanstack/react-query"

import type {
	AssessmentOutcome,
	Booking,
	BookingItemFormInput,
	CreateWalkInClientInput,
	IcvIssueDetails,
	MedicalExemptionDetails,
	ProcessingItem,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import {
	belongsToCurrentIdentity,
	stampIdentity,
	type IdentityStamped,
} from "@/services/tanstack-query/paused-mutation-identity"
import { toBooking, type BookingJson } from "@/features/bookings/api/bookings.hooks"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export const offlineMutationKeys = {
	all: ["offline"] as const,
	walkInCreate: ["offline", "walk-in", "create"] as const,
	assessmentRecord: ["offline", "processing", "assess"] as const,
}

export interface OfflineOperationMeta {
	/** Client-generated UUID identifying this offline operation. */
	clientOpId: string
	/** ISO timestamp when the staff member saved the entry offline. */
	createdAt: string
	/** Human-readable label shown in the pending-operations list. */
	summary: string
}

export interface OfflineWalkInVariables extends IdentityStamped {
	op: OfflineOperationMeta
	/** Existing client id when matched online before going offline; null for a new offline client. */
	existingClientId: string | null
	/** New client draft when encoded offline without an existing account. */
	newClient: CreateWalkInClientInput | null
	booking: {
		serviceName: string
		scheduleSlotId: number
		slotLabel: string
		form?: BookingItemFormInput
		acceptedPolicyDocumentIds: number[]
	}
}

export interface OfflineAssessmentVariables extends IdentityStamped {
	op: OfflineOperationMeta
	bookingItemId: number
	referenceNumber: string
	clientName: string
	serviceName: string
	outcome: AssessmentOutcome
	notes: string
	corrections: Record<string, string>
	document?: IcvIssueDetails | null
	exemption?: MedicalExemptionDetails | null
}

export type OfflineQueuedVariables = OfflineWalkInVariables | OfflineAssessmentVariables

export interface PendingOfflineOperation {
	kind: "walk-in" | "assessment"
	clientOpId: string
	createdAt: Date
	summary: string
	status: "pending" | "syncing" | "failed"
}

export function createOfflineOperationMeta(summary: string): OfflineOperationMeta {
	return {
		clientOpId: crypto.randomUUID(),
		createdAt: new Date().toISOString(),
		summary,
	}
}

export function stampOfflineVariables<T extends { op: OfflineOperationMeta }>(
	variables: T
): T & IdentityStamped {
	return stampIdentity(variables)
}

async function postOfflineJson<T>(path: string, idempotencyKey: string, body: unknown): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		credentials: "include",
		headers: {
			"Content-Type": "application/json",
			"Idempotency-Key": idempotencyKey,
		},
		body: JSON.stringify(body),
	})

	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			const parsed = (await response.json()) as { message?: string; error?: { message?: string } }
			message = parsed?.message ?? parsed?.error?.message ?? message
		} catch {
			// Ignore non-JSON error responses.
		}
		throw new ApiError(response.status, message)
	}

	return (await response.json()) as T
}

/**
 * Registers persisted mutation defaults under stable keys on the `QueryClient`
 * so paused offline mutations can rehydrate across browser close/reopen.
 */
export function registerOfflineMutationDefaults(queryClient: QueryClient): void {
	queryClient.setMutationDefaults(offlineMutationKeys.walkInCreate, {
		// After a replay, reload the queue and the item so the screen shows the server's record.
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["processing"] }),
		mutationFn: async (variables: OfflineWalkInVariables): Promise<Booking> => {
			if (!belongsToCurrentIdentity(variables)) {
				throw new ApiError(403, "Offline operation belongs to a different signed-in user")
			}

			let clientId = variables.existingClientId
			if (!clientId && variables.newClient) {
				const createdClient = await postOfflineJson<{ id: string }>(
					"/walk-in/clients",
					`${variables.op.clientOpId}:client`,
					variables.newClient
				)
				clientId = createdClient.id
			}

			const response = await postOfflineJson<BookingJson>(
				"/walk-in/bookings",
				variables.op.clientOpId,
				{
					clientId,
					items: [
						{
							scheduleSlotId: variables.booking.scheduleSlotId,
							...(variables.booking.form ? { form: variables.booking.form } : {}),
						},
					],
					acceptedPolicyDocumentIds: variables.booking.acceptedPolicyDocumentIds,
				}
			)

			return toBooking(response)
		},
	})

	queryClient.setMutationDefaults(offlineMutationKeys.assessmentRecord, {
		// After a replay, reload the queue and the item so the screen shows the server's record.
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["processing"] }),
		mutationFn: async (variables: OfflineAssessmentVariables): Promise<ProcessingItem> => {
			if (!belongsToCurrentIdentity(variables)) {
				throw new ApiError(403, "Offline operation belongs to a different signed-in user")
			}

			// Start assessment offline only changes the screen, so open the item on
			// the server first when it is still checked in or returned.
			const current = await fetch(`${API_BASE}/processing/items/${variables.bookingItemId}`, {
				credentials: "include",
			})
			if (current.ok) {
				const { status } = (await current.json()) as { status?: string }
				if (status === "checked_in" || status === "returned") {
					await postOfflineJson<ProcessingItem>(
						`/processing/items/${variables.bookingItemId}/open`,
						`${variables.op.clientOpId}:open`,
						{}
					)
				}
			}
			return postOfflineJson<ProcessingItem>(
				`/processing/items/${variables.bookingItemId}/assessments`,
				variables.op.clientOpId,
				{
					outcome: variables.outcome,
					notes: variables.notes,
					corrections: variables.corrections,
					document: variables.document ?? null,
					exemption: variables.exemption ?? null,
				}
			)
		},
	})
}

interface StructuralMutation {
	options: { mutationKey?: readonly unknown[] }
	state: {
		isPaused: boolean
		status: string
		variables?: unknown
	}
}

function isOfflineMutation(mutation: StructuralMutation): boolean {
	const key = mutation.options.mutationKey
	return Array.isArray(key) && key[0] === "offline"
}

function toPendingOperation(mutation: StructuralMutation): PendingOfflineOperation | null {
	if (!isOfflineMutation(mutation)) return null
	const variables = mutation.state.variables as Partial<OfflineQueuedVariables> | undefined
	if (!variables?.op?.clientOpId || !variables.op.createdAt) return null
	if (!belongsToCurrentIdentity(variables)) return null

	const key = mutation.options.mutationKey as readonly unknown[]
	const kind = key[1] === "walk-in" ? "walk-in" : "assessment"

	return {
		kind,
		clientOpId: variables.op.clientOpId,
		createdAt: new Date(variables.op.createdAt),
		summary: variables.op.summary ?? (kind === "walk-in" ? "Walk-in booking" : "Assessment"),
		status: mutation.state.isPaused
			? "pending"
			: mutation.state.status === "error"
				? "failed"
				: "syncing",
	}
}

/**
 * Lists all queued offline operations belonging to the currently signed-in user,
 * ordered chronologically by capture time.
 */
export function listPendingOfflineOperations(queryClient: QueryClient): PendingOfflineOperation[] {
	return queryClient
		.getMutationCache()
		.getAll()
		.filter(
			mutation =>
				mutation.state.isPaused ||
				mutation.state.status === "pending" ||
				mutation.state.status === "error"
		)
		.map(toPendingOperation)
		.filter((entry): entry is PendingOfflineOperation => entry !== null)
		.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
}
