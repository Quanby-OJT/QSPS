import { Reflector } from "@nestjs/core"

import type { RbacService } from "@/common/rbac/rbac.service"
import { RbacGuard } from "@/shared/guards/rbac.guard"

import { CustomReportsController } from "./custom-reports.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({ v1: { reports: {} } }))
jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))
jest.mock("@/common/rbac/rbac.service", () => ({ RbacService: jest.fn() }))
jest.mock("@/common/scope/scope.service", () => ({ ScopeService: jest.fn() }))
jest.mock("@/shared/guards/resolve-request-session", () => ({
	resolveRequestSession: async () => ({ user: { id: "fixture-client" } }),
}))
jest.mock("./custom-reports.service", () => ({ CustomReportsService: jest.fn() }))

describe("custom report permissions", () => {
	it.each(["catalog", "fields", "list", "preview", "save", "run", "export"] as const)(
		"denies and audits %s without permission",
		async route => {
			const recordPermissionDenial = jest.fn().mockResolvedValue(undefined)
			const guard = new RbacGuard(new Reflector(), {
				hasAllPermissions: jest.fn().mockResolvedValue(false),
				getMissingPermissions: jest.fn().mockResolvedValue(["reports.operations:read"]),
				recordPermissionDenial,
			} as unknown as RbacService)
			const context = {
				getClass: () => CustomReportsController,
				getHandler: () => CustomReportsController.prototype[route],
				switchToHttp: () => ({ getRequest: () => ({}) }),
			} as unknown as Parameters<RbacGuard["canActivate"]>[0]

			await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 })
			expect(recordPermissionDenial).toHaveBeenCalledWith({
				actorId: "fixture-client",
				route: `CustomReportsController.${route}`,
				requiredPermissions: ["reports.operations:read"],
				missingPermissions: ["reports.operations:read"],
			})
		}
	)
})
