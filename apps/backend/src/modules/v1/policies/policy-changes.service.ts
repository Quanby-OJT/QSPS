import { Injectable, type OnModuleInit } from "@nestjs/common"

import { isPolicyKey, type Policy, type PolicyKey } from "@repo/contracts"

import { ChangeApprovalService } from "@/common/change-approval/change-approval.service"
import { PolicyService } from "@/common/policy/policy.service"

/** A saved Policy, or the live one with the id of the change waiting for approval. */
export type PolicySaveResult = Policy & { pendingChangeRequestId: number | null }

/**
 * ADM-10: Policy values are a major change (assumption A2). A change goes
 * through {@link ChangeApprovalService} first, and is held for approval while
 * that is on for `policy_value`; otherwise it is saved at once as before
 * (ADM-6). `PolicyService` stays the only writer of `policies`.
 */
@Injectable()
export class PolicyChangesService implements OnModuleInit {
	constructor(
		private readonly policyService: PolicyService,
		private readonly changeApproval: ChangeApprovalService
	) {}

	onModuleInit(): void {
		this.changeApproval.register("policy_value", async (payload, tx, approverId) => {
			const key = payload.key
			if (typeof key !== "string" || !isPolicyKey(key)) {
				throw new Error("A policy change request names no registered policy")
			}
			await this.policyService.applyApproved(tx, key, payload.value, approverId)
			return () => this.policyService.invalidate()
		})
	}

	async update(key: PolicyKey, value: unknown, actorId: string | null): Promise<PolicySaveResult> {
		const current = await this.policyService.read(key)
		if (current.value !== value) {
			const pendingChangeRequestId = await this.changeApproval.submit(
				"policy_value",
				{
					targetId: key,
					targetLabel: current.label,
					payload: { key, value },
					oldValue: { value: current.value, isDefault: current.isDefault },
					newValue: { value },
				},
				actorId
			)
			if (pendingChangeRequestId !== null) return { ...current, pendingChangeRequestId }
		}

		const saved = await this.policyService.set(key, value, actorId)
		return { ...saved, pendingChangeRequestId: null }
	}
}
