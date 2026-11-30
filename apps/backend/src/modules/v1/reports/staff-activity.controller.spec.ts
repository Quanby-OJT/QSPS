import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { StaffActivityController } from "./staff-activity.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({
	v1: { reports: { staffActivity: {}, staffActivityDetail: {}, exportStaffActivity: {} } },
}))
jest.mock("@/common/scope/scope.service", () => ({ ScopeService: jest.fn() }))
jest.mock("./staff-activity.service", () => ({ StaffActivityService: jest.fn() }))

describe("StaffActivityController permissions", () => {
	it.each(["list", "detail", "export"] as const)(
		"requires operations report access for %s",
		method => {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, StaffActivityController.prototype[method])
			).toEqual(["reports.operations:read"])
		}
	)
})
