import { Controller, Req } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { fromNodeHeaders } from "better-auth/node"
import type { Request } from "express"

import { getAuth } from "@repo/auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { MeAccountService, RECENT_SIGN_IN_MINUTES } from "./me-account.service"

/** The signed-in user id, or an oRPC 401 (Nest exceptions become 500s inside oRPC). */
function requireUserId(session?: UserSession): string {
	const userId = session?.user?.id
	if (!userId) throw new ORPCError("UNAUTHORIZED", { message: "Authentication required" })
	return userId
}

/** True when the session was created within the last RECENT_SIGN_IN_MINUTES. */
export function signedInRecently(createdAt: Date | string | undefined, now = Date.now()): boolean {
	if (!createdAt) return false
	return now - new Date(createdAt).getTime() <= RECENT_SIGN_IN_MINUTES * 60_000
}

/** AUTH-5: a client deletes their own account. */
@Controller()
export class MeAccountController {
	constructor(private readonly account: MeAccountService) {}

	@RequirePermissions("account.profile:manage")
	@Implement(v1.me.accountDeletionInfo)
	accountDeletionInfo(@Session() session?: UserSession) {
		return implement(v1.me.accountDeletionInfo).handler(async () =>
			this.account.deletionInfo(requireUserId(session))
		)
	}

	@RequirePermissions("account.profile:manage")
	@StrictThrottle()
	@Implement(v1.me.deleteAccount)
	async deleteAccount(@Req() request: Request, @Session() session?: UserSession) {
		return implement(v1.me.deleteAccount).handler(async ({ input }) => {
			const userId = requireUserId(session)
			if (await this.account.hasPassword(userId)) {
				if (!input.password) {
					throw new ORPCError("BAD_REQUEST", {
						message: "Enter your password to delete your account",
					})
				}
				let confirmed = false
				try {
					const result = await getAuth().api.verifyPassword({
						headers: fromNodeHeaders(request.headers),
						body: { password: input.password },
					})
					confirmed = result.status === true
				} catch {
					confirmed = false
				}
				if (!confirmed)
					throw new ORPCError("BAD_REQUEST", { message: "Your password is incorrect" })
			} else if (!signedInRecently(session?.session?.createdAt)) {
				throw new ORPCError("FORBIDDEN", {
					message: `For your security, sign in again, then delete your account within ${String(RECENT_SIGN_IN_MINUTES)} minutes.`,
				})
			}
			return this.account.deleteOwnAccount(userId)
		})
	}
}
