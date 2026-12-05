import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { DemoSmsService } from "./demo-sms.service"

/**
 * RON-289 (TOR R066, demo only): the Demo SMS inbox. users.roles:manage,
 * because it shows every account's sign-in and verification codes.
 */
@Controller()
export class DemoSmsController {
	constructor(private readonly demoSms: DemoSmsService) {}

	@RequirePermissions("users.roles:manage")
	@Implement(v1.demoSms.inbox)
	inbox() {
		return implement(v1.demoSms.inbox).handler(({ input }) => this.demoSms.inbox(input))
	}
}
