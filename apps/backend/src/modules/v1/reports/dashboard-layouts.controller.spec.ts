import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { DashboardLayoutsController } from "./dashboard-layouts.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/scope/scope.service", () => ({ ScopeService: jest.fn() }))
jest.mock("./dashboard-layouts.service", () => ({ DashboardLayoutsService: jest.fn() }))
jest.mock("./dashboard-widgets.service", () => ({ DashboardWidgetsService: jest.fn() }))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		reports: {
			dashboardLayout: {},
			saveDashboardLayout: {},
			dashboardWidgets: {},
			dashboardRoleDefaults: {},
			saveDashboardRoleDefault: {},
		},
	},
}))

describe("Dashboard layout permissions", () => {
	it.each([
		["get", "reports.dashboard:read"],
		["save", "reports.dashboard:read"],
		["widgets", "reports.dashboard:read"],
		["roleDefaults", "settings.policies:manage"],
		["saveRoleDefault", "settings.policies:manage"],
	] as const)("protects %s with %s", (method, permission) => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, DashboardLayoutsController.prototype[method])
		).toEqual([permission])
	})
})
