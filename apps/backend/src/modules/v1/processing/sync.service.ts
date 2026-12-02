import { Inject, Injectable, Optional } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, eq, inArray, sql } from "drizzle-orm"

import {
	CollectOnsiteSchema,
	CreateWalkInBookingSchema,
	CreateWalkInClientSchema,
	RecordAssessmentSchema,
	type ResolveSyncOperationInput,
	type SyncOperationInput,
	type SyncOperationResult,
} from "@repo/contracts"
import {
	bookingItems,
	cashierSessions,
	idempotencyKeys,
	scheduleSlots,
	services,
	syncOperations,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { RbacService } from "@/common/rbac/rbac.service"
import { inScope, NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"
import { SCOPE_RESOLVER, type ScopeResolver } from "@/common/scope/scope.token"
import { IDEMPOTENCY_TTL_MS } from "@/shared/interceptors/idempotency-key"

import type { Transaction } from "../bookings/bookings.service"
import { PaymentService, type OfflineOnsiteCollectResult } from "../payments/payments.service"
import { WalkInService } from "../walk-in/walk-in.service"
import { ProcessingService } from "./processing.service"

const ACTION_PERMISSION = {
	"walk-in": "bookings.walk-in:create",
	"assessment": "processing.assessments:perform",
	"onsite-payment": "payments.onsite:collect",
} as const

type SyncRow = typeof syncOperations.$inferSelect
type SyncState = SyncRow["status"]

function isOpenPaymentReview(result: unknown): result is OfflineOnsiteCollectResult {
	return (
		typeof result === "object" &&
		result !== null &&
		"needsReview" in result &&
		result.needsReview === true &&
		"reviewResolved" in result &&
		result.reviewResolved === false &&
		"conflictReason" in result &&
		typeof result.conflictReason === "string"
	)
}

function isLogicalConflict(error: unknown): error is ORPCError<string, unknown> {
	return (
		error instanceof ORPCError &&
		typeof error.code === "string" &&
		["BAD_REQUEST", "CONFLICT", "FORBIDDEN", "NOT_FOUND", "UNAUTHORIZED"].includes(error.code)
	)
}

@Injectable()
export class SyncService {
	private readonly replayingStaff = new Set<string>()

	constructor(
		private readonly processingService: ProcessingService,
		private readonly walkInService: WalkInService,
		private readonly auditService: AuditService,
		private readonly rbacService: RbacService,
		private readonly paymentService: PaymentService,
		@Optional() @Inject(SCOPE_RESOLVER) private readonly scopeResolver?: ScopeResolver
	) {}

	async submit(input: SyncOperationInput, actorId: string | null): Promise<SyncOperationResult> {
		const staffId = this.requireActor(actorId)

		const operation = await db.transaction(async tx => {
			await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sync:${input.clientOpId}`}))`)

			const [existing] = await tx
				.select()
				.from(syncOperations)
				.where(eq(syncOperations.clientOpId, input.clientOpId))
				.limit(1)

			if (existing) {
				if (existing.staffId !== staffId) {
					throw new ORPCError("FORBIDDEN", {
						message: "This offline operation belongs to another staff user",
					})
				}
				if (existing.status !== "received" && existing.status !== "held") return existing
			} else {
				const [created] = await tx
					.insert(syncOperations)
					.values({
						clientOpId: input.clientOpId,
						staffId,
						cashierSessionId: input.cashierSessionId ?? null,
						kind: input.kind,
						payload: input.payload,
						capturedAt: new Date(input.capturedAt),
						dependsOn: input.dependsOn,
						status: "received",
					})
					.returning()
				if (!created) throw new Error("Offline operation could not be stored")
				await this.auditStatus(tx, created, "received")
			}

			const [current] = await tx
				.select()
				.from(syncOperations)
				.where(eq(syncOperations.clientOpId, input.clientOpId))
				.limit(1)
			if (!current) throw new Error("Stored offline operation could not be loaded")

			const permission = ACTION_PERMISSION[current.kind]
			if (!(await this.rbacService.hasPermission(staffId, permission))) {
				return this.transition(
					tx,
					current,
					"conflict",
					`Permission ${permission} is no longer available`
				)
			}

			const dependencyRows = current.dependsOn.length
				? await tx
						.select({
							clientOpId: syncOperations.clientOpId,
							staffId: syncOperations.staffId,
							status: syncOperations.status,
						})
						.from(syncOperations)
						.where(inArray(syncOperations.clientOpId, current.dependsOn))
				: []

			const unresolved = current.dependsOn.filter(
				dependency =>
					!dependencyRows.some(
						row =>
							row.clientOpId === dependency && row.staffId === staffId && row.status === "applied"
					)
			)
			if (unresolved.length > 0) {
				return this.transition(tx, current, "held", "Waiting for dependent offline operations")
			}

			try {
				const result = await tx.transaction(applyTx => this.apply(current, staffId, applyTx))
				if (current.kind === "onsite-payment" && isOpenPaymentReview(result)) {
					return this.transition(tx, current, "conflict", result.conflictReason, result)
				}
				return this.transition(tx, current, "applied", null, result)
			} catch (error) {
				if (!isLogicalConflict(error)) throw error
				return this.transition(tx, current, "conflict", error.message)
			}
		})

		if (operation.status === "applied") await this.replayReady(staffId)
		return this.toResult(operation)
	}

	async list(actorId: string | null): Promise<SyncRow[]> {
		const staffId = this.requireActor(actorId)
		const rows = await db
			.select()
			.from(syncOperations)
			.where(inArray(syncOperations.status, ["conflict", "held"]))
			.orderBy(asc(syncOperations.capturedAt), asc(syncOperations.clientOpId))
		const canManage = await this.rbacService.hasPermission(
			staffId,
			"processing.assessments:approve"
		)
		const scope = this.scopeResolver ? await this.scopeResolver.resolve(staffId) : NATIONWIDE_SCOPE

		const visible: SyncRow[] = []
		for (const row of rows) {
			if (row.staffId === staffId || (canManage && (await this.inScope(row, scope)))) {
				visible.push(row)
			}
		}
		return visible
	}

	async resolve(
		input: ResolveSyncOperationInput,
		actorId: string | null
	): Promise<SyncOperationResult> {
		const staffId = this.requireActor(actorId)
		const [operation] = await db
			.select()
			.from(syncOperations)
			.where(eq(syncOperations.clientOpId, input.clientOpId))
			.limit(1)
		if (!operation || !(await this.canResolve(operation, staffId))) {
			throw new ORPCError("NOT_FOUND", { message: "Offline operation not found" })
		}
		if (operation.status !== "conflict" && operation.status !== "held") {
			throw new ORPCError("CONFLICT", {
				message: "Only conflicted or held operations can be resolved",
			})
		}

		if (input.action === "discard") {
			const discarded = await db.transaction(async tx => {
				const updated = await this.transition(
					tx,
					operation,
					"discarded",
					null,
					null,
					input.reason,
					"sync.operation.discard",
					staffId
				)
				return updated
			})
			return this.toResult(discarded)
		}

		const payload = this.replacementPayload(operation, input.retryChanges, input.retrySameOperation)
		const retried = await db.transaction(async tx => {
			const [updated] = await tx
				.update(syncOperations)
				.set({
					payload,
					status: "received",
					conflictReason: null,
					result: null,
				})
				.where(eq(syncOperations.clientOpId, operation.clientOpId))
				.returning()
			if (!updated) throw new Error("Offline operation could not be retried")
			await this.auditService.record(
				{
					domain: "processing",
					action: "sync.operation.retry",
					actorId: staffId,
					targetType: "sync_operation",
					targetId: operation.clientOpId,
					oldValue: { status: operation.status },
					newValue: {
						status: "received",
						changedFields: input.retryChanges ? Object.keys(input.retryChanges) : [],
						...(input.retrySameOperation ? { idempotentRetry: true } : {}),
					},
					reason: input.reason,
				},
				tx
			)
			return updated
		})

		return this.submit(
			{
				clientOpId: retried.clientOpId,
				capturedAt: retried.capturedAt.toISOString(),
				dependsOn: retried.dependsOn,
				cashierSessionId: retried.cashierSessionId ?? undefined,
				kind: retried.kind,
				payload: retried.payload,
			},
			operation.staffId
		)
	}

	private replacementPayload(
		operation: SyncRow,
		changes: ResolveSyncOperationInput["retryChanges"],
		retrySameOperation?: boolean
	): Record<string, unknown> {
		const payload = { ...operation.payload }
		if (operation.kind === "onsite-payment") {
			if (changes !== undefined || retrySameOperation !== true) {
				throw new ORPCError("BAD_REQUEST", {
					message: "An onsite payment can only be retried unchanged",
				})
			}
			return payload
		}
		if (!changes || retrySameOperation === true) {
			throw new ORPCError("BAD_REQUEST", { message: "A replacement value is required" })
		}
		if (operation.kind === "walk-in") {
			if (changes.scheduleSlotId === undefined || changes.notes !== undefined) {
				throw new ORPCError("BAD_REQUEST", {
					message: "A walk-in retry needs a replacement schedule slot ID",
				})
			}
			const booking = payload.booking
			if (!booking || typeof booking !== "object" || Array.isArray(booking)) {
				throw new ORPCError("BAD_REQUEST", { message: "Walk-in booking details are missing" })
			}
			payload.booking = {
				...(booking as Record<string, unknown>),
				scheduleSlotId: changes.scheduleSlotId,
			}
			return payload
		}

		if (changes.scheduleSlotId !== undefined || changes.notes === undefined) {
			throw new ORPCError("BAD_REQUEST", {
				message: "An assessment retry needs a replacement note",
			})
		}
		payload.notes = changes.notes
		return payload
	}

	private async apply(operation: SyncRow, staffId: string, tx: Transaction): Promise<unknown> {
		const scope = this.scopeResolver ? await this.scopeResolver.resolve(staffId) : NATIONWIDE_SCOPE
		if (operation.kind === "assessment") {
			const input = RecordAssessmentSchema.parse(operation.payload)
			const current = await this.processingService.item(
				{ bookingItemId: input.bookingItemId },
				staffId,
				scope
			)
			if (current.status === "checked_in" || current.status === "returned") {
				await this.processingService.open(
					{ bookingItemId: input.bookingItemId },
					staffId,
					scope,
					tx
				)
			}
			return this.processingService.assess(input, staffId, scope, tx)
		}

		if (operation.kind === "onsite-payment") {
			const input = CollectOnsiteSchema.parse(operation.payload)
			if (!operation.cashierSessionId) {
				throw new ORPCError("BAD_REQUEST", {
					message: "The onsite payment has no cashier session",
				})
			}
			const [session] = await tx
				.select({
					id: cashierSessions.id,
					cashierId: cashierSessions.cashierId,
				})
				.from(cashierSessions)
				.where(eq(cashierSessions.id, operation.cashierSessionId))
				.limit(1)
			if (!session || session.cashierId !== staffId) {
				throw new ORPCError("FORBIDDEN", {
					message: "The cashier session belongs to another staff user",
				})
			}
			const [item] = await tx
				.select({
					locationId: bookingItems.locationId,
					serviceCategoryId: services.serviceCategoryId,
				})
				.from(bookingItems)
				.innerJoin(services, eq(services.id, bookingItems.serviceId))
				.where(eq(bookingItems.bookingId, input.bookingId))
				.limit(1)
			if (!item || !inScope(scope, item)) {
				throw new ORPCError("FORBIDDEN", {
					message: "The Booking is outside the cashier's current Scope",
				})
			}
			return this.paymentService.collectOfflineOnsite(input, staffId, operation.clientOpId, tx)
		}

		const payload = walkInPayload(operation.payload)
		let clientId = payload.existingClientId
		if (payload.newClient) {
			clientId = await this.walkInService.createOrMatchOfflineClient(payload.newClient, staffId, tx)
		}
		if (!clientId) {
			throw new ORPCError("BAD_REQUEST", { message: "The walk-in client is missing" })
		}

		const booking = CreateWalkInBookingSchema.parse({
			clientId,
			items: [
				{
					scheduleSlotId: payload.booking.scheduleSlotId,
					...(payload.booking.form ? { form: payload.booking.form } : {}),
				},
			],
			acceptedPolicyDocumentIds: payload.booking.acceptedPolicyDocumentIds,
		})
		return this.walkInService.createBooking(booking, staffId, scope, undefined, tx)
	}

	private async replayReady(staffId: string): Promise<void> {
		if (this.replayingStaff.has(staffId)) return
		this.replayingStaff.add(staffId)
		try {
			const held = await db
				.select()
				.from(syncOperations)
				.where(and(eq(syncOperations.staffId, staffId), eq(syncOperations.status, "held")))
				.orderBy(asc(syncOperations.capturedAt), asc(syncOperations.clientOpId))

			for (const operation of held) {
				const dependencies = operation.dependsOn.length
					? await db
							.select({ clientOpId: syncOperations.clientOpId, status: syncOperations.status })
							.from(syncOperations)
							.where(inArray(syncOperations.clientOpId, operation.dependsOn))
					: []
				if (
					operation.dependsOn.some(
						dependency =>
							!dependencies.some(row => row.clientOpId === dependency && row.status === "applied")
					)
				) {
					continue
				}
				await this.submit(
					{
						clientOpId: operation.clientOpId,
						capturedAt: operation.capturedAt.toISOString(),
						dependsOn: operation.dependsOn,
						cashierSessionId: operation.cashierSessionId ?? undefined,
						kind: operation.kind,
						payload: operation.payload,
					},
					staffId
				)
			}
		} finally {
			this.replayingStaff.delete(staffId)
		}
	}

	private async transition(
		tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
		row: SyncRow,
		status: SyncState,
		reason: string | null,
		result: unknown = null,
		auditReason?: string,
		action?: string,
		auditActorId?: string
	): Promise<SyncRow> {
		const [updated] = await tx
			.update(syncOperations)
			.set({
				status,
				conflictReason: reason,
				result,
			})
			.where(eq(syncOperations.clientOpId, row.clientOpId))
			.returning()
		if (!updated) throw new Error("Offline operation state could not be saved")
		const response = this.toResult(updated)
		const now = new Date()
		await tx
			.insert(idempotencyKeys)
			.values({
				authorId: row.staffId,
				key: row.clientOpId,
				response,
				createdAt: now,
				expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS),
			})
			.onConflictDoUpdate({
				target: [idempotencyKeys.authorId, idempotencyKeys.key],
				set: {
					response,
					createdAt: now,
					expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS),
				},
			})
		await this.auditService.record(
			{
				domain: "processing",
				action:
					action ?? (status === "applied" ? "sync.operation.apply" : "sync.operation.conflict"),
				actorId: auditActorId ?? row.staffId,
				targetType: "sync_operation",
				targetId: row.clientOpId,
				oldValue: { status: row.status },
				newValue: { status, kind: row.kind },
				reason: auditReason ?? reason,
			},
			tx
		)
		return updated
	}

	private async auditStatus(
		tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
		row: SyncRow,
		status: SyncState,
		reason?: string
	): Promise<void> {
		await this.auditService.record(
			{
				domain: "processing",
				action: status === "conflict" ? "sync.operation.conflict" : "sync.operation.receive",
				actorId: row.staffId,
				targetType: "sync_operation",
				targetId: row.clientOpId,
				oldValue: null,
				newValue: { status, kind: row.kind },
				reason,
			},
			tx
		)
	}

	private async inScope(operation: SyncRow, scope: ResolvedScope): Promise<boolean> {
		const raw = operation.payload
		if (operation.kind === "walk-in") {
			const booking = raw.booking
			const slotId =
				booking && typeof booking === "object" && "scheduleSlotId" in booking
					? Number(booking.scheduleSlotId)
					: NaN
			if (!Number.isInteger(slotId)) return false
			const [row] = await db
				.select({
					locationId: scheduleSlots.locationId,
					serviceCategoryId: services.serviceCategoryId,
				})
				.from(scheduleSlots)
				.innerJoin(services, eq(services.id, scheduleSlots.serviceId))
				.where(eq(scheduleSlots.id, slotId))
				.limit(1)
			return Boolean(row && inScope(scope, row))
		}

		if (operation.kind === "onsite-payment") {
			const bookingId = Number(raw.bookingId)
			if (!Number.isInteger(bookingId)) return false
			const rows = await db
				.select({
					locationId: bookingItems.locationId,
					serviceCategoryId: services.serviceCategoryId,
				})
				.from(bookingItems)
				.innerJoin(services, eq(services.id, bookingItems.serviceId))
				.where(eq(bookingItems.bookingId, bookingId))
			return rows.some(row => inScope(scope, row))
		}

		const itemId = Number(raw.bookingItemId)
		if (!Number.isInteger(itemId)) return false
		const [row] = await db
			.select({
				locationId: scheduleSlots.locationId,
				serviceCategoryId: services.serviceCategoryId,
			})
			.from(bookingItems)
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.innerJoin(services, eq(services.id, scheduleSlots.serviceId))
			.where(eq(bookingItems.id, itemId))
			.limit(1)
		return Boolean(row && inScope(scope, row))
	}

	private async canResolve(operation: SyncRow, actorId: string): Promise<boolean> {
		if (operation.staffId === actorId) return true
		if (!(await this.rbacService.hasPermission(actorId, "processing.assessments:approve"))) {
			return false
		}
		const scope = this.scopeResolver ? await this.scopeResolver.resolve(actorId) : NATIONWIDE_SCOPE
		return this.inScope(operation, scope)
	}

	private toResult(row: SyncRow): SyncOperationResult {
		return {
			clientOpId: row.clientOpId,
			status: row.status,
			conflictReason: row.conflictReason,
			result: row.result,
		}
	}

	private requireActor(actorId: string | null): string {
		if (!actorId)
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to synchronize offline work" })
		return actorId
	}
}

function walkInPayload(payload: Record<string, unknown>) {
	const schema = CreateWalkInClientSchema.nullable()
	const parsed = payload
	const existingClientId =
		typeof parsed.existingClientId === "string" ? parsed.existingClientId : null
	const newClient =
		parsed.newClient === null || parsed.newClient === undefined
			? null
			: schema.parse(parsed.newClient)
	const booking = parsed.booking
	if (!booking || typeof booking !== "object") {
		throw new ORPCError("BAD_REQUEST", { message: "Walk-in booking details are missing" })
	}
	const details = booking as Record<string, unknown>
	const scheduleSlotId = Number(details.scheduleSlotId)
	if (!Number.isInteger(scheduleSlotId) || scheduleSlotId < 1) {
		throw new ORPCError("BAD_REQUEST", { message: "Choose a valid schedule slot" })
	}
	return {
		existingClientId,
		newClient,
		booking: {
			scheduleSlotId,
			form: details.form,
			acceptedPolicyDocumentIds: Array.isArray(details.acceptedPolicyDocumentIds)
				? details.acceptedPolicyDocumentIds.map(Number)
				: [],
		},
	}
}
