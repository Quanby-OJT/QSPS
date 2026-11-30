import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { ScopeService } from "@/common/scope/scope.service"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { StaffActivityService } from "./staff-activity.service"

@Controller()
export class StaffActivityController {
	constructor(
		private readonly activity: StaffActivityService,
		private readonly scopeService: ScopeService
	) {}

	@RequirePermissions("reports.operations:read")
	@Implement(v1.reports.staffActivity)
	list(@Session() session?: UserSession) {
		return implement(v1.reports.staffActivity).handler(async ({ input }) => {
			const scope = await this.scopeService.resolve(session?.user?.id ?? null)
			return this.activity.summary(input, scope)
		})
	}

	@RequirePermissions("reports.operations:read")
	@Implement(v1.reports.staffActivityDetail)
	detail(@Session() session?: UserSession) {
		return implement(v1.reports.staffActivityDetail).handler(async ({ input }) => {
			const scope = await this.scopeService.resolve(session?.user?.id ?? null)
			return this.activity.detail(input, scope)
		})
	}

	@RequirePermissions("reports.operations:read")
	@Implement(v1.reports.exportStaffActivity)
	export(@Session() session?: UserSession) {
		return implement(v1.reports.exportStaffActivity).handler(async ({ input }) => {
			const actorId = session?.user?.id
			if (!actorId) throw new ORPCError("UNAUTHORIZED")
			const scope = await this.scopeService.resolve(actorId)
			return this.activity.export(input, scope, actorId)
		})
	}
}
