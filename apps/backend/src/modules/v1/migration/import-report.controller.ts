import { Controller, Get, NotFoundException, Param, ParseIntPipe, Res } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { ImportService } from "./import.service"
import { MIGRATION_IMPORTS_MANAGE } from "./imports.controller"

/** MIG-1: the reconciliation report as CSV. A plain route because it answers with a file. */
@Controller("v1/migration/import-batches")
export class ImportReportController {
	constructor(private readonly importService: ImportService) {}

	/** GET /api/v1/migration/import-batches/{id}/report */
	@RequirePermissions(MIGRATION_IMPORTS_MANAGE)
	@Get(":id/report")
	async report(
		@Param("id", ParseIntPipe) id: number,
		@Res() response: Response,
		@Session() session?: UserSession
	): Promise<void> {
		let file
		try {
			file = await this.importService.exportReport(id, session?.user?.id ?? null)
		} catch (error) {
			if (error instanceof ORPCError && error.code === "NOT_FOUND") {
				throw new NotFoundException(error.message)
			}
			throw error
		}
		response.setHeader("Content-Type", file.mimeType)
		response.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`)
		response.setHeader("Cache-Control", "private, no-store")
		response.end(file.buffer)
	}
}
