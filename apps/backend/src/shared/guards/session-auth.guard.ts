import {
	ForbiddenException,
	Injectable,
	UnauthorizedException,
	type CanActivate,
	type ExecutionContext,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import { fromNodeHeaders } from "better-auth/node"

import { getAuth } from "@repo/auth"

import { ALLOW_WITHOUT_MFA_KEY } from "./allow-without-mfa"
import { ALLOW_WITHOUT_PASSWORD_CHANGE_KEY } from "./allow-without-password-change"
import {
	resolveRequestSession,
	type RequestSession,
	type RequestWithSession,
} from "./resolve-request-session"

/**
 * Metadata keys set by the library decorators in `@thallesp/nestjs-better-auth`.
 * Kept as the same strings so `@AllowAnonymous` / `@Public`, `@OptionalAuth`
 * and the role decorators keep their meaning.
 */
const PUBLIC_KEY = "PUBLIC"
const OPTIONAL_KEY = "OPTIONAL"
const ROLES_KEY = "ROLES"
const ORG_ROLES_KEY = "ORG_ROLES"
const USER_PERMISSION_KEY = "USER_HAS_PERMISSION"
const MEMBER_PERMISSION_KEY = "MEMBER_HAS_PERMISSION"

interface UserPermissionCheck {
	permission?: unknown
	permissions?: unknown
	userId?: string
	role?: string
}

interface MemberPermissionCheck {
	permissions: unknown
}

interface AuthApi {
	getActiveMemberRole?: (args: { headers: Headers }) => Promise<{ role?: string | string[] } | null>
	getActiveMember?: (args: { headers: Headers }) => Promise<{ role?: string | string[] } | null>
	userHasPermission?: (args: {
		body: Record<string, unknown>
		headers: Headers
	}) => Promise<{ success?: boolean } | null>
	hasPermission?: (args: {
		body: { permissions: unknown }
		headers: Headers
	}) => Promise<{ success?: boolean } | null>
}

const unauthorized = () =>
	new UnauthorizedException({
		code: "UNAUTHORIZED",
		message: "Unauthorized",
	})

/**
 * AUTH-2: a staff account that has not set up two-factor authentication.
 * The web app reads `code` and sends the user to enrolment.
 */
export const MFA_ENROLMENT_REQUIRED = "MFA_ENROLMENT_REQUIRED"

const mfaEnrolmentRequired = () =>
	new ForbiddenException({
		code: MFA_ENROLMENT_REQUIRED,
		message: "Set up two-factor authentication to continue.",
	})

/**
 * AUTH-3: the account must set a new password first (staff password older than
 * the rotation Policy). The web app reads `code` and opens the change screen.
 */
export const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED"

const passwordChangeRequired = () =>
	new ForbiddenException({
		code: PASSWORD_CHANGE_REQUIRED,
		message: "Set a new password to continue.",
	})

const forbidden = () =>
	new ForbiddenException({
		code: "FORBIDDEN",
		message: "Insufficient permissions",
	})

/**
 * Global auth guard. Replaces the library `AuthGuard` so a session already
 * resolved earlier in the same request is reused.
 *
 * HTTP behavior matches that guard: the session and user are stored on the
 * request, then `@AllowAnonymous` / `@Public`, `@OptionalAuth`, `@Roles`,
 * `@OrgRoles`, `@UserHasPermission` and `@MemberHasPermission` are applied in
 * that order. Before the role checks, an account that must set a new password
 * is refused (AUTH-3) unless the route is `@AllowWithoutPasswordChange`, and a
 * staff account without two-factor authentication is refused (AUTH-2) unless
 * the route is `@AllowWithoutMfa`. Non-HTTP contexts deliberately fail closed with the HTTP 401
 * object. This API has no GraphQL, WebSocket or microservice entry points
 * today; adding one needs its own context handling in this guard.
 */
@Injectable()
export class SessionAuthGuard implements CanActivate {
	constructor(private readonly reflector: Reflector) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		// Deliberately fail closed for non-HTTP contexts, using the HTTP 401
		// object. This API has no GraphQL, WebSocket or microservice entry
		// points today. Adding one needs its own context handling in this guard.
		if (context.getType() !== "http") {
			throw unauthorized()
		}

		const request = context.switchToHttp().getRequest<RequestWithSession>()
		const session = await resolveRequestSession(request)
		const handler = [context.getHandler(), context.getClass()]

		if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, handler)) {
			return true
		}

		const optional = this.reflector.getAllAndOverride<boolean>(OPTIONAL_KEY, handler)
		if (!session && optional) {
			return true
		}
		if (!session) {
			throw unauthorized()
		}

		// AUTH-3: an account that must set a new password does that first. The
		// change itself is a Better Auth route, which never reaches this guard.
		if (
			(session.user as { mustResetPassword?: unknown } | undefined)?.mustResetPassword === true &&
			!this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_PASSWORD_CHANGE_KEY, handler)
		) {
			throw passwordChangeRequired()
		}

		// AUTH-2: MFA is mandatory for staff. Until it is set up, every route
		// is refused except those marked `@AllowWithoutMfa`.
		if (
			session.user?.accountType === "staff" &&
			session.user.twoFactorEnabled !== true &&
			!this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_MFA_KEY, handler)
		) {
			throw mfaEnrolmentRequired()
		}

		const headers = fromNodeHeaders(request.headers ?? {})
		const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, handler)
		if (
			requiredRoles &&
			requiredRoles.length > 0 &&
			!this.matchesRole(session.user?.role, requiredRoles)
		) {
			throw forbidden()
		}

		const requiredOrgRoles = this.reflector.getAllAndOverride<string[]>(ORG_ROLES_KEY, handler)
		if (
			requiredOrgRoles &&
			requiredOrgRoles.length > 0 &&
			!(await this.matchesOrgRole(session, headers, requiredOrgRoles))
		) {
			throw forbidden()
		}

		const userPermission = this.reflector.getAllAndOverride<UserPermissionCheck>(
			USER_PERMISSION_KEY,
			handler
		)
		if (userPermission && !(await this.userHasPermission(session, headers, userPermission))) {
			throw forbidden()
		}

		const memberPermission = this.reflector.getAllAndOverride<MemberPermissionCheck>(
			MEMBER_PERMISSION_KEY,
			handler
		)
		if (memberPermission && !(await this.memberHasPermission(session, headers, memberPermission))) {
			throw forbidden()
		}

		return true
	}

	private matchesRole(role: string | string[] | undefined, requiredRoles: string[]): boolean {
		if (!role) return false
		if (Array.isArray(role)) {
			return role.some(entry => requiredRoles.includes(entry))
		}
		if (typeof role === "string") {
			return role.split(",").some(entry => requiredRoles.includes(entry.trim()))
		}
		return false
	}

	private async matchesOrgRole(
		session: RequestSession,
		headers: Headers,
		requiredRoles: string[]
	): Promise<boolean> {
		if (!session.session?.activeOrganizationId) {
			return false
		}
		try {
			const api = getAuth().api as AuthApi
			let role: string | string[] | undefined
			if (typeof api.getActiveMemberRole === "function") {
				role = (await api.getActiveMemberRole({ headers }))?.role
			} else if (typeof api.getActiveMember === "function") {
				role = (await api.getActiveMember({ headers }))?.role
			}
			return this.matchesRole(role, requiredRoles)
		} catch {
			return false
		}
	}

	private async userHasPermission(
		session: RequestSession,
		headers: Headers,
		permissionCheck: UserPermissionCheck
	): Promise<boolean> {
		try {
			const api = getAuth().api as AuthApi
			if (typeof api.userHasPermission !== "function") {
				return false
			}
			const body: Record<string, unknown> = {}
			if (permissionCheck.userId) {
				body.userId = permissionCheck.userId
			} else if (session.user?.id) {
				body.userId = session.user.id
			}
			if (permissionCheck.role) {
				body.role = permissionCheck.role
			}
			if (permissionCheck.permission) {
				body.permissions = permissionCheck.permission
			} else if (permissionCheck.permissions) {
				body.permissions = permissionCheck.permissions
			}
			const result = await api.userHasPermission({ body, headers })
			return Boolean(result?.success)
		} catch {
			return false
		}
	}

	private async memberHasPermission(
		session: RequestSession,
		headers: Headers,
		permissionCheck: MemberPermissionCheck
	): Promise<boolean> {
		if (!session.session?.activeOrganizationId) {
			return false
		}
		try {
			const api = getAuth().api as AuthApi
			if (typeof api.hasPermission !== "function") {
				return false
			}
			const result = await api.hasPermission({
				body: { permissions: permissionCheck.permissions },
				headers,
			})
			return Boolean(result?.success)
		} catch {
			return false
		}
	}
}
