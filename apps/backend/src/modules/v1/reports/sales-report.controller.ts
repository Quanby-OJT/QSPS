import {
	BadRequestException,
	Controller,
	Get,
	Header,
	Query,
	Res,
	StreamableFile,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import { SalesReportExportSchema } from "@repo/contracts"

import { ScopeService } from "@/common/scope/scope.service"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { SalesReportExportService } from "./sales-report-export.service"
import { SalesReportService } from "./sales-report.service"

@Controller()
export class SalesReportController {
	constructor(
		private readonly reports: SalesReportService,
		private readonly exports: SalesReportExportService,
		private readonly scopes: ScopeService
	) {}

	@RequirePermissions("reports.sales:read")
	@Header("Cache-Control", "private, no-store")
	@Implement(v1.reports.sales)
	report(@Session() session?: UserSession) {
		return implement(v1.reports.sales).handler(async ({ input }) =>
			this.reports.run(input, await this.scopes.resolve(session?.user?.id ?? null))
		)
	}

	@RequirePermissions("reports.sales:read")
	@Header("Cache-Control", "private, no-store")
	@Get("v1/reports/sales/export")
	async download(
		@Query() query: Record<string, unknown>,
		@Res({ passthrough: true }) response: Response,
		@Session() session?: UserSession
	): Promise<StreamableFile> {
		const parsed = SalesReportExportSchema.safeParse(query)
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.issues.map(issue => issue.message))
		}
		const actorId = session?.user?.id ?? null
		const scope = await this.scopes.resolve(actorId)
		return this.exports.download(parsed.data, scope, actorId, response)
	}
}
