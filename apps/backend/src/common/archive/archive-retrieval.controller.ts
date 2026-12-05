import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { ArchiveRetrievalService } from "./archive-retrieval.service"

/**
 * RON-244 (TOR R173): archived notifications and payment events. Reading
 * reuses the audit log's keys: audit.logs:read to search and view,
 * audit.logs:export to download CSV.
 */
@Controller()
export class ArchiveRetrievalController {
	constructor(private readonly retrieval: ArchiveRetrievalService) {}

	@RequirePermissions("audit.logs:read")
	@Implement(v1.archive.notifications)
	async notifications(@Session() session?: UserSession) {
		return implement(v1.archive.notifications).handler(({ input }) =>
			this.retrieval.searchNotifications(input, session?.user?.id ?? null)
		)
	}

	@RequirePermissions("audit.logs:read")
	@Implement(v1.archive.paymentEvents)
	async paymentEvents(@Session() session?: UserSession) {
		return implement(v1.archive.paymentEvents).handler(({ input }) =>
			this.retrieval.searchPaymentEvents(input, session?.user?.id ?? null)
		)
	}

	@StrictThrottle()
	@RequirePermissions("audit.logs:export")
	@Implement(v1.archive.export)
	async exportCsv(@Session() session?: UserSession) {
		return implement(v1.archive.export).handler(({ input }) =>
			this.retrieval.exportCsv(input, session?.user?.id ?? null)
		)
	}
}
