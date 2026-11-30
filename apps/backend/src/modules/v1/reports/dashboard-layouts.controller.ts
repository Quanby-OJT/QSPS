import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { ScopeService } from "@/common/scope/scope.service"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { DashboardLayoutsService } from "./dashboard-layouts.service"
import { DashboardWidgetsService } from "./dashboard-widgets.service"

function actorId(session?: UserSession): string {
	const id = session?.user?.id
	if (!id) throw new ORPCError("UNAUTHORIZED")
	return id
}

@Controller()
export class DashboardLayoutsController {
	constructor(
		private readonly layouts: DashboardLayoutsService,
		private readonly dashboardWidgets: DashboardWidgetsService,
		private readonly scopeService: ScopeService
	) {}

	@RequirePermissions("reports.dashboard:read")
	@Implement(v1.reports.dashboardWidgets)
	widgets(@Session() session?: UserSession) {
		return implement(v1.reports.dashboardWidgets).handler(async ({ input }) => {
			const scope = await this.scopeService.resolve(actorId(session))
			return this.dashboardWidgets.get(input, scope)
		})
	}

	@RequirePermissions("reports.dashboard:read")
	@Implement(v1.reports.dashboardLayout)
	get(@Session() session?: UserSession) {
		return implement(v1.reports.dashboardLayout).handler(() => this.layouts.get(actorId(session)))
	}

	@RequirePermissions("reports.dashboard:read")
	@Implement(v1.reports.saveDashboardLayout)
	save(@Session() session?: UserSession) {
		return implement(v1.reports.saveDashboardLayout).handler(({ input }) =>
			this.layouts.savePersonal(actorId(session), input.components)
		)
	}

	@RequirePermissions("settings.policies:manage")
	@Implement(v1.reports.dashboardRoleDefaults)
	roleDefaults() {
		return implement(v1.reports.dashboardRoleDefaults).handler(() =>
			this.layouts.listRoleDefaults()
		)
	}

	@RequirePermissions("settings.policies:manage")
	@Implement(v1.reports.saveDashboardRoleDefault)
	saveRoleDefault(@Session() session?: UserSession) {
		return implement(v1.reports.saveDashboardRoleDefault).handler(({ input }) =>
			this.layouts.saveRoleDefault(actorId(session), input.roleId, input.components)
		)
	}
}
