import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { DemoModeService } from "./demo-mode.service"

/**
 * RON-290: GET /v1/mobile/demo-mode. Public on purpose: the banner must show
 * on signed-out screens (kiosk, sign-in), and the answer holds no secret,
 * only whether demo mode is on and the banner text. The default throttle
 * applies.
 */
@Controller()
export class DemoModeController {
	constructor(private readonly demoMode: DemoModeService) {}

	@AllowAnonymous()
	@Implement(v1.mobile.demoMode)
	demoModeStatus() {
		return implement(v1.mobile.demoMode).handler(() => this.demoMode.status())
	}
}
