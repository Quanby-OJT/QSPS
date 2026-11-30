import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { ScopeService } from "@/common/scope/scope.service"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { OperationsReportsService } from "./operations-reports.service"
import { ReportsService } from "./reports.service"

@Controller()
export class ReportsController {
	constructor(
		private readonly reportsService: ReportsService,
		private readonly scopeService: ScopeService,
		private readonly operationsReports: OperationsReportsService
	) {}
	@RequirePermissions("reports.operations:read")
	@Implement(v1.reports.operations)
	async operations(@Session() session?: UserSession) {
		return implement(v1.reports.operations).handler(async ({ input }) => {
			const scope = await this.scopeService.resolve(session?.user?.id ?? null)
			return this.operationsReports.run(input, scope)
		})
	}

	@RequirePermissions("reports.operations:read")
	@Implement(v1.reports.exportOperations)
	async exportOperations(@Session() session?: UserSession) {
		return implement(v1.reports.exportOperations).handler(async ({ input }) => {
			const actorId = session?.user?.id ?? null
			const scope = await this.scopeService.resolve(actorId)
			return this.operationsReports.export(input, scope, actorId)
		})
	}

	@RequirePermissions("reports.dashboard:read")
	@Implement(v1.reports.dashboard)
	async dashboard(@Session() session?: UserSession) {
		return implement(v1.reports.dashboard).handler(async ({ input }) => {
			const scope = await this.scopeService.resolve(session?.user?.id ?? null)
			return this.reportsService.dashboard(input.period, input.date, scope)
		})
	}

	@RequirePermissions("reports.transactions:read")
	@Implement(v1.reports.listTransactions)
	async listTransactions(@Session() session?: UserSession) {
		return implement(v1.reports.listTransactions).handler(async ({ input }) => {
			const scope = await this.scopeService.resolve(session?.user?.id ?? null)
			return this.reportsService.listTransactions(input, scope)
		})
	}

	@RequirePermissions("reports.transactions:read")
	@Implement(v1.reports.exportTransactions)
	async exportTransactions(@Session() session?: UserSession) {
		return implement(v1.reports.exportTransactions).handler(async ({ input }) => {
			const userId = session?.user?.id ?? ""
			const scope = await this.scopeService.resolve(userId)
			return this.reportsService.exportTransactions(input, scope, userId)
		})
	}

	@RequirePermissions("reports.transactions:read", "bookings.all:read")
	@Implement(v1.reports.transactionDetail)
	async transactionDetail(@Session() session?: UserSession) {
		return implement(v1.reports.transactionDetail).handler(async ({ input }) => {
			const userId = session?.user?.id ?? ""
			const scope = await this.scopeService.resolve(userId)
			return this.reportsService.transactionDetail(input.id, userId, scope)
		})
	}
}
