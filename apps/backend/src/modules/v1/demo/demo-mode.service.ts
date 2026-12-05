import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common"

import type { DemoModeStatus } from "@repo/contracts"

import { demoModeStartupWarning } from "@/config/demo-mode"
import { env } from "@/config/env.config"

/**
 * RON-290: what the clients need to draw the demo banner, and the startup
 * warning when DEMO_MODE is on in a production build. The switch itself is
 * read from `env.DEMO_MODE` (config/demo-mode.ts holds the rule).
 */
@Injectable()
export class DemoModeService implements OnApplicationBootstrap {
	private readonly logger = new Logger(DemoModeService.name)

	status(): DemoModeStatus {
		return env.DEMO_MODE
			? { demoMode: true, demoBannerText: env.DEMO_BANNER_TEXT }
			: { demoMode: false, demoBannerText: null }
	}

	/** Logs, never throws: DEMO_MODE in production is an explicit choice, not a hard block. */
	onApplicationBootstrap(): void {
		const warning = demoModeStartupWarning(env.NODE_ENV, env.DEMO_MODE)
		if (warning) {
			this.logger.warn(`!!! ${warning} !!!`)
		} else if (env.DEMO_MODE) {
			this.logger.log("DEMO_MODE is on: simulated gateways and demo tools are available.")
		}
	}
}
