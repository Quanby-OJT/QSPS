import {
	Controller,
	Get,
	HttpException,
	Inject,
	Optional,
	Param,
	ParseIntPipe,
	Res,
	UseInterceptors,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import { NO_SCOPE, SCOPE_RESOLVER, type ScopeResolver } from "@/common/scope/scope.token"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"
import { IdempotencyInterceptor } from "@/shared/interceptors/idempotency.interceptor"

import { FormSubmissionService } from "../forms/form-submissions.service"
import { FormUploadService } from "../forms/form-uploads.service"
import { PolicyDocumentService } from "../policies/policy-documents.service"
import { ExpediteService } from "./expedite.service"

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

/**
 * BKG-6: Expedite Bookings. Client routes need `bookings.expedite:request`;
 * staff routes need `bookings.expedite:approve`. RbacGuard answers 403 and
 * audits the denial without the key; ExpediteService checks Scope (404 and
 * a denied audit outside it).
 */
@Controller()
export class ExpediteController {
	constructor(
		private readonly expediteService: ExpediteService,
		private readonly policyDocumentService: PolicyDocumentService,
		private readonly formSubmissionService: FormSubmissionService,
		private readonly formUploadService: FormUploadService,
		@Optional() @Inject(SCOPE_RESOLVER) private readonly scopeResolver?: ScopeResolver
	) {}

	/** ADM-2: no resolver wired in means no Scope, so a wiring mistake fails closed. */
	private async scopeOf(session?: UserSession) {
		return this.scopeResolver ? this.scopeResolver.resolve(actorId(session)) : NO_SCOPE
	}

	@RequirePermissions("bookings.expedite:request")
	@Implement(v1.expedite.settings)
	async settings() {
		return implement(v1.expedite.settings).handler(() => this.expediteService.settings())
	}

	// RON-297: the calendar of dates that can be requested.
	@RequirePermissions("bookings.expedite:request")
	@Implement(v1.expedite.dates)
	async dates() {
		return implement(v1.expedite.dates).handler(({ input }) => this.expediteService.dates(input))
	}

	@RequirePermissions("bookings.expedite:request")
	@Implement(v1.expedite.policies)
	async policies() {
		return implement(v1.expedite.policies).handler(({ input }) =>
			this.policyDocumentService.forService(input.serviceId)
		)
	}

	@RequirePermissions("bookings.expedite:request")
	@Implement(v1.expedite.form)
	async form() {
		return implement(v1.expedite.form).handler(({ input }) =>
			this.formSubmissionService.forService(input.serviceId)
		)
	}

	// Stored in the client's own pending folder; the request confirms it (FRM-2b).
	@StrictThrottle()
	@RequirePermissions("bookings.expedite:request")
	@Implement(v1.expedite.upload)
	async upload(@Session() session?: UserSession) {
		return implement(v1.expedite.upload).handler(({ input }) =>
			this.formUploadService.upload(input.file, actorId(session))
		)
	}

	@RequirePermissions("bookings.expedite:request")
	@Implement(v1.expedite.mine)
	async mine(@Session() session?: UserSession) {
		return implement(v1.expedite.mine).handler(() => this.expediteService.mine(actorId(session)))
	}

	// Idempotent: a double click with the same Idempotency-Key replays the first request.
	@StrictThrottle()
	@RequirePermissions("bookings.expedite:request")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.expedite.request)
	async request(@Session() session?: UserSession) {
		return implement(v1.expedite.request).handler(({ input }) =>
			this.expediteService.request(input, actorId(session))
		)
	}

	@RequirePermissions("bookings.expedite:approve")
	@Implement(v1.expedite.queue)
	async queue(@Session() session?: UserSession) {
		return implement(v1.expedite.queue).handler(async ({ input }) =>
			this.expediteService.queue(input, await this.scopeOf(session))
		)
	}

	@RequirePermissions("bookings.expedite:approve")
	@Implement(v1.expedite.slots)
	async slots(@Session() session?: UserSession) {
		return implement(v1.expedite.slots).handler(async ({ input }) =>
			this.expediteService.slots(
				input.bookingId,
				input.date,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	@RequirePermissions("bookings.expedite:approve")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.expedite.approve)
	async approve(@Session() session?: UserSession) {
		return implement(v1.expedite.approve).handler(async ({ input }) =>
			this.expediteService.approve(
				input.bookingId,
				input.scheduleSlotId,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	@RequirePermissions("bookings.expedite:approve")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.expedite.reject)
	async reject(@Session() session?: UserSession) {
		return implement(v1.expedite.reject).handler(async ({ input }) =>
			this.expediteService.reject(
				input.bookingId,
				input.reason,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	/**
	 * GET /api/v1/expedite/queue/{bookingId}/document. A plain route rather
	 * than oRPC because it answers with the file's bytes. Sent as an
	 * attachment and never cached, since it is a personal travel document.
	 */
	@RequirePermissions("bookings.expedite:approve")
	@Get("v1/expedite/queue/:bookingId/document")
	async document(
		@Param("bookingId", ParseIntPipe) bookingId: number,
		@Res() response: Response,
		@Session() session?: UserSession
	): Promise<void> {
		let file: Awaited<ReturnType<ExpediteService["document"]>>
		try {
			file = await this.expediteService.document(
				bookingId,
				actorId(session),
				await this.scopeOf(session)
			)
		} catch (error) {
			// The service speaks oRPC errors; this route is plain Nest.
			if (error instanceof ORPCError) throw new HttpException(error.message, error.status)
			throw error
		}
		response.setHeader("Cache-Control", "private, no-store")
		response.setHeader("Content-Type", file.contentType)
		response.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`)
		response.setHeader("X-Content-Type-Options", "nosniff")
		response.setHeader("Content-Length", String(file.body.length))
		response.end(Buffer.from(file.body))
	}
}
