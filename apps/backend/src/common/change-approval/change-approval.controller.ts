import { Controller, UseInterceptors } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"
import { IdempotencyInterceptor } from "@/shared/interceptors/idempotency.interceptor"

import { ChangeApprovalService } from "./change-approval.service"

/**
 * ADM-10: the change approval queue and its switches. Every route needs
 * `settings.changes:approve`; RbacGuard answers 403 and audits the denial for
 * anyone without it. Settings changes are nationwide, so there is no Scope check.
 */
@Controller()
export class ChangeApprovalController {
	constructor(private readonly changeApproval: ChangeApprovalService) {}

	@RequirePermissions("settings.changes:approve")
	@Implement(v1.changeRequests.list)
	async list() {
		return implement(v1.changeRequests.list).handler(({ input }) =>
			this.changeApproval.list(input.status)
		)
	}

	@StrictThrottle()
	@RequirePermissions("settings.changes:approve")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.changeRequests.approve)
	async approve(@Session() session?: UserSession) {
		return implement(v1.changeRequests.approve).handler(({ input }) =>
			this.changeApproval.approve(input.id, session?.user?.id ?? null)
		)
	}

	@StrictThrottle()
	@RequirePermissions("settings.changes:approve")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.changeRequests.reject)
	async reject(@Session() session?: UserSession) {
		return implement(v1.changeRequests.reject).handler(({ input }) =>
			this.changeApproval.reject(input.id, session?.user?.id ?? null, input.reason)
		)
	}

	/** RON-254: the dashboard warns approvers while fewer than two exist. */
	@RequirePermissions("settings.changes:approve")
	@Implement(v1.changeRequests.approvers)
	async approvers() {
		return implement(v1.changeRequests.approvers).handler(() => this.changeApproval.approvers())
	}

	@RequirePermissions("settings.changes:approve")
	@Implement(v1.changeRequests.settings)
	async settings() {
		return implement(v1.changeRequests.settings).handler(() => this.changeApproval.settings())
	}

	@StrictThrottle()
	@RequirePermissions("settings.changes:approve")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.changeRequests.setSetting)
	async setSetting(@Session() session?: UserSession) {
		return implement(v1.changeRequests.setSetting).handler(({ input }) =>
			this.changeApproval.setSetting(input.type, input.required, session?.user?.id ?? null)
		)
	}
}
