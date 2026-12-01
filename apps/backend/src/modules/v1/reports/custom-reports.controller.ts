import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { ScopeService } from "@/common/scope/scope.service"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { CustomReportsService } from "./custom-reports.service"

@Controller()
@RequirePermissions("reports.operations:read")
export class CustomReportsController {
	constructor(
		private readonly reports: CustomReportsService,
		private readonly scopes: ScopeService
	) {}

	private async viewer(session?: UserSession) {
		const actorId = session?.user?.id
		if (!actorId) throw new ORPCError("UNAUTHORIZED")
		return { actorId, scope: await this.scopes.resolve(actorId) }
	}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.customCatalog)
	catalog(@Session() session?: UserSession) {
		return implement(v1.reports.customCatalog).handler(async () => {
			const { scope } = await this.viewer(session)
			return this.reports.catalog(scope)
		})
	}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.customFields)
	fields(@Session() session?: UserSession) {
		return implement(v1.reports.customFields).handler(async ({ input }) => {
			const { scope } = await this.viewer(session)
			return this.reports.fields(input.categoryId, scope)
		})
	}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.customList)
	list(@Session() session?: UserSession) {
		return implement(v1.reports.customList).handler(async () => {
			const { actorId, scope } = await this.viewer(session)
			return this.reports.list(actorId, scope)
		})
	}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.customPreview)
	preview(@Session() session?: UserSession) {
		return implement(v1.reports.customPreview).handler(async ({ input }) => {
			const { scope } = await this.viewer(session)
			return this.reports.preview(input, scope)
		})
	}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.customSave)
	save(@Session() session?: UserSession) {
		return implement(v1.reports.customSave).handler(async ({ input }) => {
			const { actorId, scope } = await this.viewer(session)
			return this.reports.save(input, actorId, scope)
		})
	}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.customRun)
	run(@Session() session?: UserSession) {
		return implement(v1.reports.customRun).handler(async ({ input }) => {
			const { actorId, scope } = await this.viewer(session)
			return this.reports.run(input, actorId, scope)
		})
	}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.customExport)
	export(@Session() session?: UserSession) {
		return implement(v1.reports.customExport).handler(async ({ input }) => {
			const { actorId, scope } = await this.viewer(session)
			return this.reports.export(input, actorId, scope)
		})
	}
}
