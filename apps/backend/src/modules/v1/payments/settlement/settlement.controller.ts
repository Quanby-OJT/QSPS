import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { SettlementService } from "./settlement.service"

function requireActor(session?: UserSession): string {
	const id = session?.user?.id
	if (!id) throw new ORPCError("UNAUTHORIZED", { message: "Sign in first" })
	return id
}

/**
 * RON-287 (PAY-8): settlement files and reconciliation. Reading needs
 * `payments.reconciliation:read` (Auditor, Super Admin); importing,
 * generating a demo file and resolving need `payments.deposits:verify`
 * (Module Admin, Super Admin). RbacGuard answers 403 and audits the denial.
 */
@Controller()
export class SettlementController {
	constructor(private readonly settlementService: SettlementService) {}

	@RequirePermissions("payments.reconciliation:read")
	@Implement(v1.settlements.list)
	list() {
		return implement(v1.settlements.list).handler(({ input }) => this.settlementService.list(input))
	}

	@RequirePermissions("payments.reconciliation:read")
	@Implement(v1.settlements.get)
	get() {
		return implement(v1.settlements.get).handler(({ input }) =>
			this.settlementService.get(input.batchId)
		)
	}

	@RequirePermissions("payments.reconciliation:read")
	@Implement(v1.settlements.report)
	report() {
		return implement(v1.settlements.report).handler(({ input }) =>
			this.settlementService.report(input)
		)
	}

	@StrictThrottle()
	@RequirePermissions("payments.deposits:verify")
	@Implement(v1.settlements.import)
	import(@Session() session?: UserSession) {
		return implement(v1.settlements.import).handler(({ input }) =>
			this.settlementService.import(input, requireActor(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions("payments.deposits:verify")
	@Implement(v1.settlements.resolveLine)
	resolveLine(@Session() session?: UserSession) {
		return implement(v1.settlements.resolveLine).handler(({ input }) =>
			this.settlementService.resolveLine(input, requireActor(session))
		)
	}

	@RequirePermissions("payments.deposits:verify")
	@Implement(v1.settlements.generateDemo)
	generateDemo() {
		return implement(v1.settlements.generateDemo).handler(({ input }) =>
			this.settlementService.generateDemo(input)
		)
	}
}
