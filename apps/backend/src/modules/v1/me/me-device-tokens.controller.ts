import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { MeDeviceTokensService } from "./me-device-tokens.service"

/** The signed-in user id, or an oRPC 401 (Nest exceptions become 500s inside oRPC). */
function requireUserId(session?: UserSession): string {
	const userId = session?.user?.id
	if (!userId) throw new ORPCError("UNAUTHORIZED", { message: "Authentication required" })
	return userId
}

/**
 * Push tokens of the signed-in user's phones (MOB-5). Every route needs
 * `account.profile:manage`; the record is always the caller's own.
 */
@Controller()
export class MeDeviceTokensController {
	constructor(private readonly tokens: MeDeviceTokensService) {}

	@RequirePermissions("account.profile:manage")
	@Implement(v1.me.registerDeviceToken)
	async register(@Session() session?: UserSession) {
		return implement(v1.me.registerDeviceToken).handler(({ input }) =>
			this.tokens.register(requireUserId(session), input.platform, input.token)
		)
	}

	@RequirePermissions("account.profile:manage")
	@Implement(v1.me.removeDeviceToken)
	async remove(@Session() session?: UserSession) {
		return implement(v1.me.removeDeviceToken).handler(({ input }) =>
			this.tokens.remove(requireUserId(session), input.token)
		)
	}
}
