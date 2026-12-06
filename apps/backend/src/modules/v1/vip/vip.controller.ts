import { Controller, Inject, Optional, UseInterceptors } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { NO_SCOPE, SCOPE_RESOLVER, type ScopeResolver } from "@/common/scope/scope.token"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"
import { IdempotencyInterceptor } from "@/shared/interceptors/idempotency.interceptor"

import { FormSubmissionService } from "../forms/form-submissions.service"
import { FormUploadService } from "../forms/form-uploads.service"
import { PolicyDocumentService } from "../policies/policy-documents.service"
import { WalkInService } from "../walk-in/walk-in.service"
import { VipService } from "./vip.service"

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

/**
 * BKG-7: VIP Bookings. Every route needs `bookings.vip:create`; RbacGuard
 * answers 403 and audits the denial without it. VipService checks Scope.
 */
@Controller()
export class VipController {
	constructor(
		private readonly vipService: VipService,
		private readonly walkInService: WalkInService,
		private readonly policyDocumentService: PolicyDocumentService,
		private readonly formSubmissionService: FormSubmissionService,
		private readonly formUploadService: FormUploadService,
		@Optional() @Inject(SCOPE_RESOLVER) private readonly scopeResolver?: ScopeResolver
	) {}

	/** ADM-2: no resolver wired in means no Scope, so a wiring mistake fails closed. */
	private async scopeOf(session?: UserSession) {
		return this.scopeResolver ? this.scopeResolver.resolve(actorId(session)) : NO_SCOPE
	}

	@RequirePermissions("bookings.vip:create")
	@Implement(v1.vip.lookupClients)
	async lookupClients() {
		return implement(v1.vip.lookupClients).handler(({ input }) =>
			this.walkInService.lookup(input.query)
		)
	}

	/** RON-302: only the Locations and Services inside the caller's Scope. */
	@RequirePermissions("bookings.vip:create")
	@Implement(v1.vip.options)
	async options(@Session() session?: UserSession) {
		return implement(v1.vip.options).handler(async () =>
			this.vipService.options(actorId(session), await this.scopeOf(session))
		)
	}

	@RequirePermissions("bookings.vip:create")
	@Implement(v1.vip.slots)
	async slots(@Session() session?: UserSession) {
		return implement(v1.vip.slots).handler(async ({ input }) =>
			this.vipService.slots(
				input.serviceId,
				input.locationId,
				input.date,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	@RequirePermissions("bookings.vip:create")
	@Implement(v1.vip.policies)
	async policies() {
		return implement(v1.vip.policies).handler(({ input }) =>
			this.policyDocumentService.forService(input.serviceId)
		)
	}

	@RequirePermissions("bookings.vip:create")
	@Implement(v1.vip.form)
	async form() {
		return implement(v1.vip.form).handler(({ input }) =>
			this.formSubmissionService.forService(input.serviceId)
		)
	}

	@StrictThrottle()
	@RequirePermissions("bookings.vip:create")
	@Implement(v1.vip.uploadFormFile)
	async uploadFormFile(@Session() session?: UserSession) {
		return implement(v1.vip.uploadFormFile).handler(({ input }) =>
			this.formUploadService.upload(input.file, actorId(session))
		)
	}

	// Idempotent: a double click with the same Idempotency-Key replays the first booking.
	@RequirePermissions("bookings.vip:create")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.vip.createBooking)
	async createBooking(@Session() session?: UserSession) {
		return implement(v1.vip.createBooking).handler(async ({ input }) =>
			this.vipService.createBooking(input, actorId(session), await this.scopeOf(session))
		)
	}
}
