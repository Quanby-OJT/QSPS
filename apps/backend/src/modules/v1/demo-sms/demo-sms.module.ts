import { Module } from "@nestjs/common"

import { isDemoMode } from "@repo/auth/sms"

import { DemoSmsController } from "./demo-sms.controller"
import { DemoSmsService } from "./demo-sms.service"

/**
 * The inbox route exists only when DEMO_MODE is on at startup; otherwise the
 * app has no such route and answers 404 before any guard runs.
 */
export function demoSmsControllers(environment: NodeJS.ProcessEnv = process.env) {
	return isDemoMode(environment) ? [DemoSmsController] : []
}

/** RON-289 (TOR R066, demo only): Demo SMS inbox. */
@Module({
	controllers: demoSmsControllers(),
	providers: [DemoSmsService],
})
export class DemoSmsModule {}
