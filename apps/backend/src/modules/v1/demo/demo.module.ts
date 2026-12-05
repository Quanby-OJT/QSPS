import { Module } from "@nestjs/common"

import { PaymentsModule } from "../payments/payments.module"
import { DemoCheckoutController } from "./demo-checkout.controller"
import { DemoCheckoutService } from "./demo-checkout.service"
import { DemoModeController } from "./demo-mode.controller"
import { DemoModeService } from "./demo-mode.service"

/**
 * RON-290: demo mode. The status endpoint the banners read, the startup
 * warning, and the demo gateways' mock checkout (RON-285). Everything here
 * that simulates something answers 404 while DEMO_MODE is off.
 */
@Module({
	imports: [PaymentsModule],
	controllers: [DemoModeController, DemoCheckoutController],
	providers: [DemoModeService, DemoCheckoutService],
	exports: [DemoModeService],
})
export class DemoModule {}
