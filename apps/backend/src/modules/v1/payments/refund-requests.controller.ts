import { Controller, Inject, Optional, UseInterceptors } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { NO_SCOPE, SCOPE_RESOLVER, type ScopeResolver } from "@/common/scope/scope.token"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"
import { IdempotencyInterceptor } from "@/shared/interceptors/idempotency.interceptor"

import { RefundRequestService } from "./refund-requests.service"

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

/**
 * Refund and forfeiture requests (PAY-7). Reading needs
 * `payments.transactions:read`, filing `payments.refunds:request`, and
 * approving, rejecting and settling `payments.refunds:approve`. RbacGuard
 * answers 403 and audits the denial without the key; RefundRequestService
 * applies Scope and refuses the person who filed a request.
 */
@Controller()
export class RefundRequestsController {
	constructor(
		private readonly refundRequestService: RefundRequestService,
		@Optional() @Inject(SCOPE_RESOLVER) private readonly scopeResolver?: ScopeResolver
	) {}

	private async scopeOf(session?: UserSession) {
		return this.scopeResolver ? this.scopeResolver.resolve(actorId(session)) : NO_SCOPE
	}

	@RequirePermissions("payments.transactions:read")
	@Implement(v1.refundRequests.list)
	async list(@Session() session?: UserSession) {
		return implement(v1.refundRequests.list).handler(async ({ input }) =>
			this.refundRequestService.list(input, actorId(session), await this.scopeOf(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions("payments.refunds:request")
	@Implement(v1.refundRequests.file)
	async file(@Session() session?: UserSession) {
		return implement(v1.refundRequests.file).handler(async ({ input }) =>
			this.refundRequestService.file(input, actorId(session), await this.scopeOf(session))
		)
	}

	// RON-299: the client cancels their own paid booking and asks for a refund.
	// Own booking only (404 otherwise); a retried request with the same
	// Idempotency-Key replays the first answer.
	@StrictThrottle()
	@RequirePermissions("bookings.own:cancel")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.refundRequests.cancelOwnAndRequest)
	async cancelOwnAndRequest(@Session() session?: UserSession) {
		return implement(v1.refundRequests.cancelOwnAndRequest).handler(({ input }) =>
			this.refundRequestService.cancelOwnAndRequest(input, actorId(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions("payments.refunds:approve")
	@Implement(v1.refundRequests.decide)
	async decide(@Session() session?: UserSession) {
		return implement(v1.refundRequests.decide).handler(async ({ input }) =>
			this.refundRequestService.decide(input, actorId(session), await this.scopeOf(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions("payments.refunds:approve")
	@Implement(v1.refundRequests.settle)
	async settle(@Session() session?: UserSession) {
		return implement(v1.refundRequests.settle).handler(async ({ input }) =>
			this.refundRequestService.settle(input, actorId(session), await this.scopeOf(session))
		)
	}
}
