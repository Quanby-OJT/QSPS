import {
	ConflictException,
	Controller,
	ForbiddenException,
	Get,
	Logger,
	NotFoundException,
	Param,
	ParseIntPipe,
	Res,
} from "@nestjs/common"
import { pipeline } from "node:stream/promises"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { TurnoverService } from "./turnover.service"

/** MIG-6: every turnover route needs this key (Super Admin only by default). */
export const MIGRATION_EXPORTS_CREATE = "migration.exports:create" as const

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

@Controller()
export class TurnoverController {
	constructor(private readonly turnoverService: TurnoverService) {}

	@RequirePermissions(MIGRATION_EXPORTS_CREATE)
	@Implement(v1.turnover.list)
	async list(@Session() session?: UserSession) {
		return implement(v1.turnover.list).handler(() => this.turnoverService.list(actorId(session)))
	}

	@StrictThrottle()
	@RequirePermissions(MIGRATION_EXPORTS_CREATE)
	@Implement(v1.turnover.create)
	async create(@Session() session?: UserSession) {
		return implement(v1.turnover.create).handler(() =>
			this.turnoverService.request(actorId(session))
		)
	}
}

/** The encrypted archive. A plain route because it answers with a file. */
@Controller("v1/migration/turnover-exports")
export class TurnoverDownloadController {
	private readonly logger = new Logger(TurnoverDownloadController.name)

	constructor(private readonly turnoverService: TurnoverService) {}

	/** GET /api/v1/migration/turnover-exports/{id}/download */
	@RequirePermissions(MIGRATION_EXPORTS_CREATE)
	@Get(":id/download")
	async download(
		@Param("id", ParseIntPipe) id: number,
		@Res() response: Response,
		@Session() session?: UserSession
	): Promise<void> {
		let file
		try {
			file = await this.turnoverService.download(id, actorId(session))
		} catch (error) {
			if (error instanceof ORPCError) {
				if (error.code === "NOT_FOUND") throw new NotFoundException(error.message)
				if (error.code === "FORBIDDEN") throw new ForbiddenException(error.message)
				if (error.code === "CONFLICT") throw new ConflictException(error.message)
			}
			throw error
		}
		response.setHeader("Content-Type", "application/octet-stream")
		response.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`)
		response.setHeader("Cache-Control", "private, no-store")
		if (file.sizeBytes !== null) response.setHeader("Content-Length", String(file.sizeBytes))
		// Streamed: the archive holds every stored file and the source, so it is never buffered.
		try {
			await pipeline(file.body, response)
		} catch (error) {
			// The client went away or storage failed mid-file; the headers are already sent.
			this.logger.warn(`Turnover export ${id} download stopped: ${String(error)}`)
			response.destroy()
		}
	}
}
