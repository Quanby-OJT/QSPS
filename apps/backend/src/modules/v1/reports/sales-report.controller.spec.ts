import { Reflector } from "@nestjs/core"

import type { RbacService } from "@/common/rbac/rbac.service"
import { RbacGuard } from "@/shared/guards/rbac.guard"

import { SalesReportController } from "./sales-report.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@repo/contracts", () => ({}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({ v1: { reports: { sales: {} } } }))
jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))
jest.mock("@/common/rbac/rbac.service", () => ({ RbacService: jest.fn() }))
jest.mock("@/common/scope/scope.service", () => ({ ScopeService: jest.fn() }))
jest.mock("@/shared/guards/resolve-request-session", () => ({
	resolveRequestSession: async () => ({ user: { id: "signed-in-client" } }),
}))
jest.mock("./sales-report.service", () => ({ SalesReportService: jest.fn() }))
jest.mock("./sales-report-export.service", () => ({ SalesReportExportService: jest.fn() }))

describe("sales report authorization", () => {
	it.each(["report", "download"] as const)(
		"denies and audits %s for a signed-in user without permission",
		async route => {
			const recordPermissionDenial = jest.fn().mockResolvedValue(undefined)
			const rbac = {
				hasAllPermissions: jest.fn().mockResolvedValue(false),
				getMissingPermissions: jest.fn().mockResolvedValue(["reports.sales:read"]),
				recordPermissionDenial,
			}
			const guard = new RbacGuard(new Reflector(), rbac as unknown as RbacService)
			const context = {
				getClass: () => SalesReportController,
				getHandler: () => SalesReportController.prototype[route],
				switchToHttp: () => ({ getRequest: () => ({}) }),
			} as unknown as Parameters<RbacGuard["canActivate"]>[0]

			await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 })
			expect(recordPermissionDenial).toHaveBeenCalledWith({
				actorId: "signed-in-client",
				route: `SalesReportController.${route}`,
				requiredPermissions: ["reports.sales:read"],
				missingPermissions: ["reports.sales:read"],
			})
		}
	)
})
