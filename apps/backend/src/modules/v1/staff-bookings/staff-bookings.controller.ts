import { Controller, Inject, Optional, UseInterceptors } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { NO_SCOPE, SCOPE_RESOLVER, type ScopeResolver } from "@/common/scope/scope.token"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { IdempotencyInterceptor } from "@/shared/interceptors/idempotency.interceptor"

import { StaffBookingsService } from "./staff-bookings.service"

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

/**
 * BKG-8: staff reschedule and override. Without the route's key RbacGuard
 * answers 403 and audits the denial; StaffBookingsService checks Scope (404
 * and a denied audit outside it).
 */
@Controller()
export class StaffBookingsController {
	constructor(
		private readonly staffBookingsService: StaffBookingsService,
		@Optional() @Inject(SCOPE_RESOLVER) private readonly scopeResolver?: ScopeResolver
	) {}

	/** ADM-2: no resolver wired in means no Scope, so a wiring mistake fails closed. */
	private async scopeOf(session?: UserSession) {
		return this.scopeResolver ? this.scopeResolver.resolve(actorId(session)) : NO_SCOPE
	}

	@RequirePermissions("bookings.all:read")
	@Implement(v1.staffBookings.lookup)
	async lookup(@Session() session?: UserSession) {
		return implement(v1.staffBookings.lookup).handler(async ({ input }) =>
			this.staffBookingsService.lookup(
				input.referenceNumber,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	@RequirePermissions("bookings.all:reschedule")
	@Implement(v1.staffBookings.slots)
	async slots(@Session() session?: UserSession) {
		return implement(v1.staffBookings.slots).handler(async ({ input }) =>
			this.staffBookingsService.slots(
				input.bookingId,
				input.bookingItemId,
				input.date,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	// Idempotent: a double click with the same Idempotency-Key replays the first move.
	@RequirePermissions("bookings.all:reschedule")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.staffBookings.reschedule)
	async reschedule(@Session() session?: UserSession) {
		return implement(v1.staffBookings.reschedule).handler(async ({ input }) =>
			this.staffBookingsService.reschedule(input, actorId(session), await this.scopeOf(session))
		)
	}

	@RequirePermissions("bookings.all:override")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.staffBookings.reinstate)
	async reinstate(@Session() session?: UserSession) {
		return implement(v1.staffBookings.reinstate).handler(async ({ input }) =>
			this.staffBookingsService.reinstate(
				input.bookingId,
				input.reason,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	// RON-292: idempotent like the other overrides; an already-paid Booking is refused (409).
	@RequirePermissions("bookings.all:override")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.staffBookings.markPaid)
	async markPaid(@Session() session?: UserSession) {
		return implement(v1.staffBookings.markPaid).handler(async ({ input }) =>
			this.staffBookingsService.markPaid(
				input.bookingId,
				input.reason,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}

	@RequirePermissions("bookings.all:override")
	@UseInterceptors(IdempotencyInterceptor)
	@Implement(v1.staffBookings.cancel)
	async cancel(@Session() session?: UserSession) {
		return implement(v1.staffBookings.cancel).handler(async ({ input }) =>
			this.staffBookingsService.cancel(
				input.bookingId,
				input.reason,
				actorId(session),
				await this.scopeOf(session)
			)
		)
	}
}
