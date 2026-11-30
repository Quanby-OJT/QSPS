import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { ImportService } from "./import.service"

/** MIG-1: every import route needs this key; a denial is audited by RbacGuard. */
export const MIGRATION_IMPORTS_MANAGE = "migration.imports:manage" as const

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

@Controller()
export class ImportsController {
	constructor(private readonly importService: ImportService) {}

	@RequirePermissions(MIGRATION_IMPORTS_MANAGE)
	@Implement(v1.migration.list)
	async list() {
		return implement(v1.migration.list).handler(() => this.importService.list())
	}

	@StrictThrottle()
	@RequirePermissions(MIGRATION_IMPORTS_MANAGE)
	@Implement(v1.migration.create)
	async create(@Session() session?: UserSession) {
		return implement(v1.migration.create).handler(({ input }) =>
			this.importService.create(input.entity, input.file, actorId(session))
		)
	}

	@RequirePermissions(MIGRATION_IMPORTS_MANAGE)
	@Implement(v1.migration.get)
	async get() {
		return implement(v1.migration.get).handler(({ input }) => this.importService.get(input.id))
	}

	@RequirePermissions(MIGRATION_IMPORTS_MANAGE)
	@Implement(v1.migration.rows)
	async rows() {
		return implement(v1.migration.rows).handler(({ input }) => this.importService.rows(input))
	}

	@StrictThrottle()
	@RequirePermissions(MIGRATION_IMPORTS_MANAGE)
	@Implement(v1.migration.commit)
	async commit(@Session() session?: UserSession) {
		return implement(v1.migration.commit).handler(({ input }) =>
			this.importService.commit(input.id, actorId(session))
		)
	}
}
