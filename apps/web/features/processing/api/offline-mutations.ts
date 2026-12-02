"use client"

import type { QueryClient } from "@tanstack/react-query"

import {
	OfflineOnsitePaymentResultSchema,
	type AssessmentOutcome,
	type Booking,
	type BookingItemFormInput,
	type CollectOnsiteInput,
	type CreateWalkInClientInput,
	type IcvIssueDetails,
	type MedicalExemptionDetails,
	type OfflineOnsitePaymentResult,
	type ProcessingItem,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import {
	belongsToCurrentIdentity,
	stampIdentity,
	type IdentityStamped,
} from "@/services/tanstack-query/paused-mutation-identity"
import { isFinalServerAnswer } from "@/services/tanstack-query/server-answer"
import { toBooking, type BookingJson } from "@/features/bookings/api/bookings.hooks"
import { toItem, type ItemJson } from "@/features/processing/api/processing.hooks"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`
let offlineReplayTail: Promise<void> = Promise.resolve()

function serializeOfflineReplay<T>(run: () => Promise<T>): Promise<T> {
	const replay = offlineReplayTail.then(run, run)
	offlineReplayTail = replay.then(
		() => undefined,
		() => undefined
	)
	return replay
}

export const offlineMutationKeys = {
	all: ["offline"] as const,
	walkInCreate: ["offline", "walk-in", "create"] as const,
	assessmentRecord: ["offline", "processing", "assess"] as const,
	onsitePayment: ["offline", "cashier", "onsite-payment"] as const,
}

export interface OfflineOperationMeta {
	/** Client-generated UUID identifying this offline operation. */
	clientOpId: string
	/** ISO timestamp when the staff member saved the entry offline. */
	createdAt: string
	/** Earlier client operation IDs that must apply before this entry. */
	dependsOn?: string[]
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

export interface OfflineOnsitePaymentVariables extends IdentityStamped, CollectOnsiteInput {
	op: OfflineOperationMeta
	cashierSessionId: number
	referenceNumber: string
}

export type OfflineQueuedVariables =
	| OfflineWalkInVariables
	| OfflineAssessmentVariables
	| OfflineOnsitePaymentVariables

export interface PendingOfflineOperation {
	kind: "walk-in" | "assessment" | "onsite-payment"
	clientOpId: string
	createdAt: Date
	summary: string
	status: "pending" | "syncing" | "failed"
	cashierSessionId?: number
	bookingId?: number
	amountCentavos?: number
	serverConflict?: boolean
}

export function createOfflineOperationMeta(
	summary: string,
	dependsOn: readonly string[] = []
): OfflineOperationMeta {
	return {
		clientOpId: crypto.randomUUID(),
		createdAt: new Date().toISOString(),
		dependsOn: [...dependsOn],
		summary,
	}
}

/** Repeated offline assessments on one item must replay after earlier assessments. */
export function dependenciesForAssessment(
	queryClient: QueryClient,
	bookingItemId: number
): string[] {
	return queryClient
		.getMutationCache()
		.getAll()
		.filter(mutation => {
			const key = mutation.options.mutationKey
			return (
				Array.isArray(key) && key[0] === "offline" && key[1] === "processing" && key[2] === "assess"
			)
		})
		.filter(
			mutation =>
				mutation.state.isPaused ||
				mutation.state.status === "pending" ||
				mutation.state.status === "error"
		)
		.map(mutation => mutation.state.variables as OfflineAssessmentVariables | undefined)
		.filter(
			(variables): variables is OfflineAssessmentVariables =>
				variables?.bookingItemId === bookingItemId &&
				Boolean(variables.op?.clientOpId) &&
				belongsToCurrentIdentity(variables)
		)
		.sort((left, right) => left.op.createdAt.localeCompare(right.op.createdAt))
		.map(variables => variables.op.clientOpId)
}

export function stampOfflineVariables<T extends { op: OfflineOperationMeta }>(
	variables: T
): T & IdentityStamped {
	return stampIdentity(variables)
}

/** Network failures and 5xx answers are retried; the server dedupes by clientOpId. */
function shouldRetryOfflineSync(failureCount: number, error: unknown): boolean {
	return !isFinalServerAnswer(error) && failureCount < 5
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
		retry: shouldRetryOfflineSync,
		// After a replay, reload the queue and the item so the screen shows the server's record.
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["processing"] }),
		mutationFn: (variables: OfflineWalkInVariables): Promise<Booking> =>
			serializeOfflineReplay(async () => {
				if (!belongsToCurrentIdentity(variables)) {
					throw new ApiError(403, "Offline operation belongs to a different signed-in user")
				}

				const response = await postOfflineJson<{
					status: string
					conflictReason: string | null
					result: BookingJson | null
				}>("/processing/sync", variables.op.clientOpId, {
					clientOpId: variables.op.clientOpId,
					capturedAt: variables.op.createdAt,
					dependsOn: variables.op.dependsOn ?? [],
					kind: "walk-in",
					payload: {
						existingClientId: variables.existingClientId,
						newClient: variables.newClient,
						booking: variables.booking,
					},
				})

				if (response.status !== "applied" || !response.result) {
					throw new ApiError(409, response.conflictReason ?? "Offline operation needs attention")
				}
				return toBooking(response.result)
			}),
	})

	queryClient.setMutationDefaults(offlineMutationKeys.assessmentRecord, {
		retry: shouldRetryOfflineSync,
		// After a replay, reload the queue and the item so the screen shows the server's record.
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["processing"] }),
		mutationFn: (variables: OfflineAssessmentVariables): Promise<ProcessingItem> =>
			serializeOfflineReplay(async () => {
				if (!belongsToCurrentIdentity(variables)) {
					throw new ApiError(403, "Offline operation belongs to a different signed-in user")
				}

				const response = await postOfflineJson<{
					status: string
					conflictReason: string | null
					result: ItemJson | null
				}>("/processing/sync", variables.op.clientOpId, {
					clientOpId: variables.op.clientOpId,
					capturedAt: variables.op.createdAt,
					dependsOn: variables.op.dependsOn ?? [],
					kind: "assessment",
					payload: {
						bookingItemId: variables.bookingItemId,
						outcome: variables.outcome,
						notes: variables.notes,
						corrections: variables.corrections,
						document: variables.document ?? null,
						exemption: variables.exemption ?? null,
					},
				})
				if (response.status !== "applied" || !response.result) {
					throw new ApiError(409, response.conflictReason ?? "Offline operation needs attention")
				}
				return toItem(response.result)
			}),
	})

	queryClient.setMutationDefaults(offlineMutationKeys.onsitePayment, {
		retry: shouldRetryOfflineSync,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["cashier-offline"] })
			void queryClient.invalidateQueries({ queryKey: ["payments", "cashier"] })
		},
		mutationFn: (variables: OfflineOnsitePaymentVariables): Promise<OfflineOnsitePaymentResult> =>
			serializeOfflineReplay(async () => {
				if (!belongsToCurrentIdentity(variables)) {
					throw new ApiError(403, "Offline operation belongs to a different signed-in user")
				}

				const response = await postOfflineJson<{
					status: string
					conflictReason: string | null
					result: unknown
				}>("/processing/sync", variables.op.clientOpId, {
					clientOpId: variables.op.clientOpId,
					capturedAt: variables.op.createdAt,
					dependsOn: variables.op.dependsOn ?? [],
					cashierSessionId: variables.cashierSessionId,
					kind: "onsite-payment",
					payload: {
						bookingId: variables.bookingId,
						tenderType: variables.tenderType,
						amountDueCentavos: variables.amountDueCentavos,
						amountReceivedCentavos: variables.amountReceivedCentavos,
					},
				})

				if (response.status !== "applied" || response.result === null) {
					throw new ApiError(409, response.conflictReason ?? "Offline payment needs attention")
				}
				return OfflineOnsitePaymentResultSchema.parse(response.result)
			}),
	})
}

interface StructuralMutation {
	options: { mutationKey?: readonly unknown[] }
	state: {
		isPaused: boolean
		status: string
		variables?: unknown
		error?: unknown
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
	const kind =
		key[1] === "walk-in" ? "walk-in" : key[1] === "cashier" ? "onsite-payment" : "assessment"
	const paymentVariables =
		kind === "onsite-payment" ? (variables as OfflineOnsitePaymentVariables) : null
	const serverConflict =
		mutation.state.error instanceof ApiError && mutation.state.error.status === 409

	return {
		kind,
		clientOpId: variables.op.clientOpId,
		createdAt: new Date(variables.op.createdAt),
		summary:
			variables.op.summary ??
			(kind === "walk-in"
				? "Walk-in booking"
				: kind === "onsite-payment"
					? `Payment ${paymentVariables?.referenceNumber ?? ""}`.trim()
					: "Assessment"),
		status: mutation.state.isPaused
			? "pending"
			: mutation.state.status === "error"
				? "failed"
				: "syncing",
		...(serverConflict ? { serverConflict: true } : {}),
		...(paymentVariables
			? {
					cashierSessionId: paymentVariables.cashierSessionId,
					bookingId: paymentVariables.bookingId,
					amountCentavos: paymentVariables.amountDueCentavos,
				}
			: {}),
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

/**
 * Re-sends offline operations that were in flight, or failed without a final
 * server answer, when the page closed (for example the backend restarted
 * mid-sync). Paused ones are left to `resumePausedMutations`. Operations of a
 * different signed-in user are dropped, never sent.
 */
export function resumeInterruptedOfflineMutations(queryClient: QueryClient): number {
	const cache = queryClient.getMutationCache()
	const interrupted = cache
		.getAll()
		.filter(
			mutation =>
				isOfflineMutation(mutation) &&
				!mutation.state.isPaused &&
				(mutation.state.status === "pending" ||
					(mutation.state.status === "error" && !isFinalServerAnswer(mutation.state.error)))
		)
	let resumed = 0
	for (const mutation of interrupted) {
		const variables = mutation.state.variables as Partial<OfflineQueuedVariables> | undefined
		if (!variables?.op?.clientOpId || !belongsToCurrentIdentity(variables)) {
			cache.remove(mutation)
			continue
		}
		void mutation.continue().catch(() => undefined)
		resumed++
	}
	return resumed
}
