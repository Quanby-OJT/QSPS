import { Module } from "@nestjs/common"

import { DemoModeController } from "./demo-mode.controller"
import { DemoModeService } from "./demo-mode.service"

/**
 * RON-290: demo mode. The status endpoint the banners read, and the startup
 * warning. Everything it adds that simulates something answers 404 while
 * DEMO_MODE is off.
 */
@Module({
	controllers: [DemoModeController],
	providers: [DemoModeService],
	exports: [DemoModeService],
})
export class DemoModule {}
