import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { DemoCheckoutService } from "./demo-checkout.service"

/**
 * RON-285: the demo gateways' mock checkout. Public on purpose, like a real
 * gateway's hosted page: the client's browser arrives from the gateway link
 * with no session (the mobile app opens it in an external browser). Nothing
 * is trusted without the gateway's signature on the link, and every route
 * answers 404 while DEMO_MODE is off.
 */
@Controller()
export class DemoCheckoutController {
	constructor(private readonly checkout: DemoCheckoutService) {}

	@AllowAnonymous()
	@Implement(v1.demoCheckout.get)
	get() {
		return implement(v1.demoCheckout.get).handler(({ input }) => this.checkout.get(input))
	}

	@AllowAnonymous()
	@StrictThrottle()
	@Implement(v1.demoCheckout.complete)
	complete() {
		return implement(v1.demoCheckout.complete).handler(({ input }) => this.checkout.complete(input))
	}
}
