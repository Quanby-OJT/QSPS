import {
	BadRequestException,
	Controller,
	Get,
	HttpException,
	Param,
	ParseIntPipe,
	Query,
	Res,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import { CollectionReportExportSchema } from "@repo/contracts"

import { ScopeService } from "@/common/scope/scope.service"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { CollectionReportService, type ReportAccess } from "./collection-reports.service"

const COLLECT = "payments.onsite:collect"
const VERIFY = "payments.deposits:verify"

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

/** The service speaks oRPC errors; the file routes below are plain Nest. */
async function plain<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work()
	} catch (error) {
		if (error instanceof ORPCError) throw new HttpException(error.message, error.status)
		throw error
	}
}

/**
 * The collecting officer's own collections (PAY-10): `payments.onsite:collect`.
 * RbacGuard answers 403 and audits the denial without the key; the service
 * keeps each officer to their own reports.
 */
@Controller()
export class MyCollectionsController {
	constructor(
		private readonly reports: CollectionReportService,
		private readonly scopes: ScopeService
	) {}

	@RequirePermissions(COLLECT)
	@Implement(v1.myCollections.open)
	open(@Session() session?: UserSession) {
		return implement(v1.myCollections.open).handler(() => this.reports.myOpenDays(actorId(session)))
	}

	@RequirePermissions(COLLECT)
	@Implement(v1.myCollections.list)
	list(@Session() session?: UserSession) {
		return implement(v1.myCollections.list).handler(({ input }) =>
			this.reports.myReports(input, actorId(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions(COLLECT)
	@Implement(v1.myCollections.close)
	close(@Session() session?: UserSession) {
		return implement(v1.myCollections.close).handler(async ({ input }) =>
			this.reports.close(input, actorId(session), await this.scopes.resolve(actorId(session)))
		)
	}

	@RequirePermissions(COLLECT)
	@Implement(v1.myCollections.get)
	get(@Session() session?: UserSession) {
		return implement(v1.myCollections.get).handler(({ input }) =>
			this.reports.myReport(input.id, actorId(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions(COLLECT)
	@Implement(v1.myCollections.uploadSlip)
	uploadSlip(@Session() session?: UserSession) {
		return implement(v1.myCollections.uploadSlip).handler(({ input }) =>
			this.reports.uploadSlip(input.file, actorId(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions(COLLECT)
	@Implement(v1.myCollections.recordDeposit)
	recordDeposit(@Session() session?: UserSession) {
		return implement(v1.myCollections.recordDeposit).handler(({ input }) =>
			this.reports.recordDeposit(input, actorId(session))
		)
	}

	/** GET /api/v1/my-collections/:id/export?format=pdf|xlsx: the Report of Collections and Deposits. */
	@RequirePermissions(COLLECT)
	@Get("v1/my-collections/:id/export")
	async export(
		@Param("id", ParseIntPipe) id: number,
		@Query() query: Record<string, unknown>,
		@Res() response: Response,
		@Session() session?: UserSession
	): Promise<void> {
		await sendExport(this.reports, id, query, actorId(session), { mode: "mine" }, response)
	}

	@RequirePermissions(COLLECT)
	@Get("v1/my-collections/:id/deposits/:depositId/slip")
	async slip(
		@Param("id", ParseIntPipe) id: number,
		@Param("depositId", ParseIntPipe) depositId: number,
		@Res() response: Response,
		@Session() session?: UserSession
	): Promise<void> {
		await sendSlip(this.reports, id, depositId, actorId(session), { mode: "mine" }, response)
	}
}

/** Supervisors (PAY-10): `payments.deposits:verify`, limited by Location Scope. */
@Controller()
export class CollectionReportsController {
	constructor(
		private readonly reports: CollectionReportService,
		private readonly scopes: ScopeService
	) {}

	@RequirePermissions(VERIFY)
	@Implement(v1.collectionReports.overview)
	overview(@Session() session?: UserSession) {
		return implement(v1.collectionReports.overview).handler(async ({ input }) =>
			this.reports.overview(input, await this.scopes.resolve(actorId(session)))
		)
	}

	@RequirePermissions(VERIFY)
	@Implement(v1.collectionReports.get)
	get(@Session() session?: UserSession) {
		return implement(v1.collectionReports.get).handler(async ({ input }) =>
			this.reports.report(input.id, actorId(session), await this.scopes.resolve(actorId(session)))
		)
	}

	@StrictThrottle()
	@RequirePermissions(VERIFY)
	@Implement(v1.collectionReports.verify)
	verify(@Session() session?: UserSession) {
		return implement(v1.collectionReports.verify).handler(async ({ input }) =>
			this.reports.verify(input.id, actorId(session), await this.scopes.resolve(actorId(session)))
		)
	}

	@RequirePermissions(VERIFY)
	@Get("v1/collection-reports/:id/export")
	async export(
		@Param("id", ParseIntPipe) id: number,
		@Query() query: Record<string, unknown>,
		@Res() response: Response,
		@Session() session?: UserSession
	): Promise<void> {
		const scope = await this.scopes.resolve(actorId(session))
		await sendExport(
			this.reports,
			id,
			query,
			actorId(session),
			{ mode: "supervisor", scope },
			response
		)
	}

	@RequirePermissions(VERIFY)
	@Get("v1/collection-reports/:id/deposits/:depositId/slip")
	async slip(
		@Param("id", ParseIntPipe) id: number,
		@Param("depositId", ParseIntPipe) depositId: number,
		@Res() response: Response,
		@Session() session?: UserSession
	): Promise<void> {
		const scope = await this.scopes.resolve(actorId(session))
		await sendSlip(
			this.reports,
			id,
			depositId,
			actorId(session),
			{ mode: "supervisor", scope },
			response
		)
	}
}

async function sendExport(
	reports: CollectionReportService,
	id: number,
	query: Record<string, unknown>,
	actor: string | null,
	access: ReportAccess,
	response: Response
): Promise<void> {
	const parsed = CollectionReportExportSchema.safeParse(query)
	if (!parsed.success) {
		throw new BadRequestException(parsed.error.issues.map(issue => issue.message))
	}
	const file = await plain(() => reports.export(id, parsed.data.format, actor, access))
	response.setHeader("Cache-Control", "private, no-store")
	response.setHeader("Content-Type", file.mimeType)
	response.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`)
	response.setHeader("Content-Length", String(file.buffer.length))
	response.end(file.buffer)
}

async function sendSlip(
	reports: CollectionReportService,
	id: number,
	depositId: number,
	actor: string | null,
	access: ReportAccess,
	response: Response
): Promise<void> {
	const file = await plain(() => reports.slip(id, depositId, actor, access))
	response.setHeader("Cache-Control", "private, no-store")
	response.setHeader("Content-Type", file.contentType)
	response.setHeader("Content-Disposition", `inline; filename="${file.fileName}"`)
	response.setHeader("X-Content-Type-Options", "nosniff")
	response.setHeader("Content-Length", String(file.body.length))
	response.end(Buffer.from(file.body))
}
