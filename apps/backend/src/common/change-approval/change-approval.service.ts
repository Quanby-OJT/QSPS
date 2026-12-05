import { Injectable, Logger } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, isNull, or } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
	ADMIN_ROLE,
	APPROVAL_SETTING_CHANGE_TYPE,
	CHANGE_REQUEST_TYPE_LABELS,
	CHANGE_REQUEST_TYPES,
	MIN_CHANGE_APPROVERS,
	type ChangeApprovalSetting,
	type ChangeApprovers,
	type ChangeRequest,
	type ChangeRequestStatus,
	type ChangeRequestType,
	type HeldChangeRequestType,
} from "@repo/contracts"
import {
	changeRequests,
	permissions,
	rolePermissions,
	roles,
	userRoles,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { NotificationService } from "@/common/notifications/notification.service"
import { PolicyService } from "@/common/policy/policy.service"

/** Audit domain shared with the other admin settings changes (ADM-6). */
const AUDIT_DOMAIN_SETTINGS = "settings"

/** The permission that approves a held change. Seeded to Super Admin only. */
export const APPROVE_PERMISSION = "settings.changes:approve"

export type ChangeTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** What a caller hands over when its change may be held. */
export interface ProposedChange {
	/** The changed record: a Service id, Policy key, role id or channel code. */
	targetId: string
	/** What the approver sees, e.g. the Service or role name. */
	targetLabel: string
	/** What the owning service's applier needs to apply the change. */
	payload: Record<string, unknown>
	/** The live values now, and the values asked for, for the before and after view. */
	oldValue: Record<string, unknown>
	newValue: Record<string, unknown>
}

/**
 * How an owning service applies an approved change of its type. Runs inside
 * the approval's transaction, through the same checks and audit entry as a
 * direct save, with the approver as the actor. May return work to do once the
 * transaction commits, such as clearing a cache.
 */
export type ChangeApplier = (
	payload: Record<string, unknown>,
	tx: ChangeTransaction,
	approverId: string
) => Promise<(() => Promise<void>) | void>

type ChangeRequestRow = typeof changeRequests.$inferSelect

/**
 * ADM-10: major configuration changes held until a holder of
 * `settings.changes:approve` approves them (DOMAIN-MODEL.md `change_requests`).
 *
 * The only code that writes `change_requests`. Owning services register how
 * their change type is applied ({@link register}), and call {@link submit}
 * before they write: when approval is on for the type, the change is stored
 * as pending and the live value stays as it was. Approving runs the owning
 * service's applier in the same transaction that marks the request approved,
 * so a change is either applied and approved, or neither.
 */
@Injectable()
export class ChangeApprovalService {
	private readonly logger = new Logger(ChangeApprovalService.name)
	private readonly appliers = new Map<HeldChangeRequestType, ChangeApplier>()

	constructor(
		private readonly auditService: AuditService,
		private readonly policyService: PolicyService
	) {
		// RON-253: an approved "switch approval off" request is applied here,
		// in the approval's transaction, with the approver as the actor.
		this.register(APPROVAL_SETTING_CHANGE_TYPE, async (payload, tx, approverId) => {
			const type = payload.type
			if (!isSwitchableType(type) || payload.required !== false) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: "The approval switch change is not valid",
				})
			}
			await this.policyService.writeChangeApprovalRequired(type, false, approverId, tx)
			return () => this.policyService.invalidate()
		})
	}

	/** Called once by each owning service, when its module starts. */
	register(type: HeldChangeRequestType, applier: ChangeApplier): void {
		this.appliers.set(type, applier)
	}

	/**
	 * Whether changes of this type are held for approval right now. Switching
	 * approval off (RON-253) is always held.
	 */
	async isRequired(type: HeldChangeRequestType): Promise<boolean> {
		if (type === APPROVAL_SETTING_CHANGE_TYPE) return true
		return (await this.policyService.changeApprovalRequired())[type]
	}

	/**
	 * Refuse early, with the same 409 {@link submit} gives, when a change to
	 * this record is already waiting. For callers that save other fields before
	 * holding the major one, so they never save half a change.
	 */
	async assertNoPending(
		type: HeldChangeRequestType,
		targetId: string,
		targetLabel: string
	): Promise<void> {
		const [pending] = await db
			.select({ id: changeRequests.id })
			.from(changeRequests)
			.where(
				and(
					eq(changeRequests.type, type),
					eq(changeRequests.targetId, targetId),
					eq(changeRequests.status, "pending")
				)
			)
			.limit(1)
		if (pending) throw alreadyPending(targetLabel, pending.id)
	}

	/**
	 * Hold a change for approval when its type needs it. Returns the pending
	 * request's id, or null when approval is off for the type and the caller
	 * should save the change itself as before.
	 */
	async submit(
		type: HeldChangeRequestType,
		change: ProposedChange,
		actorId: string | null
	): Promise<number | null> {
		if (!(await this.isRequired(type))) return null
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to change settings" })
		}
		return this.hold(type, change, actorId)
	}

	/** Store a pending change request, audit it and tell the other approvers. */
	private async hold(
		type: HeldChangeRequestType,
		change: ProposedChange,
		actorId: string
	): Promise<number> {
		return db.transaction(async tx => {
			const [pending] = await tx
				.select({ id: changeRequests.id })
				.from(changeRequests)
				.where(
					and(
						eq(changeRequests.type, type),
						eq(changeRequests.targetId, change.targetId),
						eq(changeRequests.status, "pending")
					)
				)
				.limit(1)
			if (pending) throw alreadyPending(change.targetLabel, pending.id)

			const [row] = await tx
				.insert(changeRequests)
				.values({
					type,
					targetId: change.targetId,
					targetLabel: change.targetLabel,
					payload: change.payload,
					oldValue: change.oldValue,
					newValue: change.newValue,
					requestedBy: actorId,
				})
				.returning({ id: changeRequests.id })
			if (!row) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: "Change request could not be saved",
				})
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_SETTINGS,
					action: "change_request.submit",
					actorId,
					targetType: "change_request",
					targetId: String(row.id),
					oldValue: { type, target: change.targetId, ...change.oldValue },
					newValue: { type, target: change.targetId, ...change.newValue },
				},
				tx
			)

			for (const approverId of await this.approverIds(tx)) {
				if (approverId === actorId) continue
				await NotificationService.enqueueForStaff(tx, approverId, "change_request_pending", row.id)
			}

			return row.id
		})
	}

	/** Held changes, pending ones by default (oldest first); decided ones newest first. */
	async list(status: ChangeRequestStatus = "pending"): Promise<ChangeRequest[]> {
		const requester = alias(users, "requester")
		const decider = alias(users, "decider")
		const rows = await db
			.select({
				request: changeRequests,
				requestedByEmail: requester.email,
				decidedByEmail: decider.email,
			})
			.from(changeRequests)
			.leftJoin(requester, eq(changeRequests.requestedBy, requester.id))
			.leftJoin(decider, eq(changeRequests.decidedBy, decider.id))
			.where(eq(changeRequests.status, status))
			.orderBy(
				status === "pending" ? asc(changeRequests.createdAt) : desc(changeRequests.decidedAt),
				asc(changeRequests.id)
			)
			.limit(200)
		return rows.map(row => toChangeRequest(row.request, row.requestedByEmail, row.decidedByEmail))
	}

	/**
	 * Apply a pending change. The requester can never approve their own change:
	 * that is refused with 403 and audited as denied, like a missing permission.
	 */
	async approve(id: number, approverId: string | null): Promise<ChangeRequest> {
		if (!approverId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to approve changes" })
		}

		const afterCommit = await db.transaction(async tx => {
			const request = await this.lockPending(tx, id, "change_request.approve", approverId)
			if (request.requestedBy === approverId) {
				await this.denyOwnApproval(request, approverId)
			}

			const applier = this.appliers.get(request.type)
			if (!applier) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: `Changes of type "${request.type}" cannot be applied`,
				})
			}
			const done = await applier(request.payload, tx, approverId)

			await this.decide(tx, request, { status: "approved", decidedBy: approverId })
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_SETTINGS,
					action: "change_request.approve",
					actorId: approverId,
					targetType: "change_request",
					targetId: String(request.id),
					oldValue: { type: request.type, target: request.targetId, ...request.oldValue },
					newValue: { type: request.type, target: request.targetId, ...request.newValue },
				},
				tx
			)
			await NotificationService.enqueueForStaff(
				tx,
				request.requestedBy,
				"change_request_approved",
				request.id
			)
			return done
		})

		if (afterCommit) {
			try {
				await afterCommit()
			} catch (error) {
				this.logger.error(
					`Change request ${id} was applied, but its follow-up step failed`,
					error instanceof Error ? error.stack : undefined
				)
			}
		}
		return this.get(id)
	}

	/** Refuse a pending change: nothing is applied, and the requester is told why. */
	async reject(id: number, approverId: string | null, reason: string): Promise<ChangeRequest> {
		if (!approverId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to reject changes" })
		}

		await db.transaction(async tx => {
			const request = await this.lockPending(tx, id, "change_request.reject", approverId)
			await this.decide(tx, request, {
				status: "rejected",
				decidedBy: approverId,
				rejectionReason: reason,
			})
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_SETTINGS,
					action: "change_request.reject",
					actorId: approverId,
					targetType: "change_request",
					targetId: String(request.id),
					oldValue: { type: request.type, target: request.targetId, ...request.oldValue },
					newValue: { type: request.type, target: request.targetId, ...request.newValue },
					reason,
				},
				tx
			)
			if (request.requestedBy !== approverId) {
				await NotificationService.enqueueForStaff(
					tx,
					request.requestedBy,
					"change_request_rejected",
					request.id
				)
			}
		})
		return this.get(id)
	}

	/**
	 * Whether each change type is held for approval, with the waiting request
	 * to switch it off, if any (RON-253).
	 */
	async settings(): Promise<ChangeApprovalSetting[]> {
		const required = await this.policyService.changeApprovalRequired()
		const pending = await db
			.select({ id: changeRequests.id, targetId: changeRequests.targetId })
			.from(changeRequests)
			.where(
				and(
					eq(changeRequests.type, APPROVAL_SETTING_CHANGE_TYPE),
					eq(changeRequests.status, "pending")
				)
			)
		const pendingByType = new Map(pending.map(row => [row.targetId, row.id]))
		return CHANGE_REQUEST_TYPES.map(type => ({
			type,
			label: CHANGE_REQUEST_TYPE_LABELS[type],
			required: required[type],
			pendingChangeRequestId: pendingByType.get(type) ?? null,
		}))
	}

	/**
	 * Turn approval on or off for one type (RON-253, TOR R209/R047).
	 *
	 * Switching approval OFF weakens the two-person rule, so it is itself held
	 * as an `approval_setting` change request: it takes effect only when a
	 * different approver approves it, and the requester can never approve
	 * their own (see {@link approve}).
	 *
	 * Decision: switching approval back ON applies at once. It only makes
	 * changes stricter, so a second approver adds no protection, and holding
	 * it would leave the weaker setting live while the request waits.
	 */
	async setSetting(
		type: ChangeRequestType,
		required: boolean,
		actorId: string | null
	): Promise<ChangeApprovalSetting[]> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to change settings" })
		}
		if (required) {
			await this.policyService.setChangeApprovalRequired(type, true, actorId)
			return this.settings()
		}
		if (!(await this.isRequired(type))) return this.settings()

		await this.hold(
			APPROVAL_SETTING_CHANGE_TYPE,
			{
				targetId: type,
				targetLabel: CHANGE_REQUEST_TYPE_LABELS[type],
				payload: { type, required: false },
				oldValue: { required: true },
				newValue: { required: false },
			},
			actorId
		)
		return this.settings()
	}

	/**
	 * RON-254 (R209): how many active staff can approve. Nobody may approve
	 * their own request, so with fewer than two approvers a held change can
	 * never be approved; the admin dashboard warns while that is the case.
	 * Approval is checked when a request is decided, not when it was made,
	 * so requests made while only one approver existed can be approved once a
	 * second approver is added.
	 */
	async approvers(): Promise<ChangeApprovers> {
		const approverCount = (await this.approverIds(db)).length
		return {
			approverCount,
			minimum: MIN_CHANGE_APPROVERS,
			belowMinimum: approverCount < MIN_CHANGE_APPROVERS,
		}
	}

	/** One change request, with the emails of who asked and who decided. */
	async get(id: number): Promise<ChangeRequest> {
		const requester = alias(users, "requester")
		const decider = alias(users, "decider")
		const [row] = await db
			.select({
				request: changeRequests,
				requestedByEmail: requester.email,
				decidedByEmail: decider.email,
			})
			.from(changeRequests)
			.leftJoin(requester, eq(changeRequests.requestedBy, requester.id))
			.leftJoin(decider, eq(changeRequests.decidedBy, decider.id))
			.where(eq(changeRequests.id, id))
		if (!row) {
			throw new ORPCError("NOT_FOUND", { message: `Change request #${id} was not found` })
		}
		return toChangeRequest(row.request, row.requestedByEmail, row.decidedByEmail)
	}

	/** The request, locked until the transaction ends, if it is still pending. */
	private async lockPending(
		tx: ChangeTransaction,
		id: number,
		action: string,
		actorId: string
	): Promise<ChangeRequestRow> {
		const [request] = await tx
			.select()
			.from(changeRequests)
			.where(eq(changeRequests.id, id))
			.for("update")
		if (!request) {
			throw new ORPCError("NOT_FOUND", { message: `Change request #${id} was not found` })
		}
		if (request.status !== "pending") {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_SETTINGS,
				action,
				outcome: "denied",
				actorId,
				targetType: "change_request",
				targetId: String(id),
				reason: `already_${request.status}`,
			})
			throw new ORPCError("CONFLICT", {
				message: `Change request #${id} was already ${request.status}`,
			})
		}
		return request
	}

	/**
	 * Refuse the requester's own approval with 403. The denial is recorded
	 * outside the approval's transaction, which rolls back, so it survives.
	 */
	private async denyOwnApproval(request: ChangeRequestRow, actorId: string): Promise<never> {
		await this.auditService.record({
			domain: AUDIT_DOMAIN_SETTINGS,
			action: "change_request.approve",
			outcome: "denied",
			actorId,
			targetType: "change_request",
			targetId: String(request.id),
			reason: "own_request",
		})
		throw new ORPCError("FORBIDDEN", {
			message: "You cannot approve a change you requested. Another approver must approve it.",
		})
	}

	private async decide(
		tx: ChangeTransaction,
		request: ChangeRequestRow,
		decision: {
			status: "approved" | "rejected"
			decidedBy: string
			rejectionReason?: string
		}
	): Promise<void> {
		const now = new Date()
		await tx
			.update(changeRequests)
			.set({
				status: decision.status,
				decidedBy: decision.decidedBy,
				decidedAt: now,
				rejectionReason: decision.rejectionReason ?? null,
				updatedAt: now,
			})
			.where(eq(changeRequests.id, request.id))
	}

	/**
	 * Active staff who can approve: Super Admin, and any role granted
	 * `settings.changes:approve` or `settings:*`.
	 */
	private async approverIds(tx: ChangeTransaction | typeof db): Promise<string[]> {
		const rows = await tx
			.selectDistinct({ id: users.id })
			.from(users)
			.innerJoin(userRoles, eq(userRoles.userId, users.id))
			.innerJoin(roles, eq(roles.id, userRoles.roleId))
			.leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
			.leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
			.where(
				and(
					isNull(users.disabledAt),
					isNull(users.deletedAt),
					or(
						eq(roles.name, ADMIN_ROLE),
						eq(permissions.name, APPROVE_PERMISSION),
						eq(permissions.name, "settings:*")
					)
				)
			)
		return rows.map(row => row.id)
	}
}

function isSwitchableType(value: unknown): value is ChangeRequestType {
	return (CHANGE_REQUEST_TYPES as readonly unknown[]).includes(value)
}

function alreadyPending(targetLabel: string, id: number): ORPCError<"CONFLICT", unknown> {
	return new ORPCError("CONFLICT", {
		message: `A change to ${targetLabel} is already waiting for approval (request #${id}). Wait for it to be approved or rejected first.`,
	})
}

function toChangeRequest(
	row: ChangeRequestRow,
	requestedByEmail: string | null,
	decidedByEmail: string | null
): ChangeRequest {
	return {
		id: row.id,
		type: row.type,
		targetId: row.targetId,
		targetLabel: row.targetLabel,
		oldValue: row.oldValue,
		newValue: row.newValue,
		status: row.status,
		requestedById: row.requestedBy,
		requestedByEmail,
		requestedAt: row.createdAt,
		decidedByEmail,
		decidedAt: row.decidedAt,
		rejectionReason: row.rejectionReason,
	}
}
