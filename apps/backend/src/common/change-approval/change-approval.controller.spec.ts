import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { ChangeApprovalController } from "./change-approval.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@/config/api-versions.config", () => ({ v1: { changeRequests: {} } }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/shared/interceptors/idempotency.interceptor", () => ({
	IdempotencyInterceptor: class IdempotencyInterceptor {},
}))
jest.mock("./change-approval.service", () => ({ ChangeApprovalService: jest.fn() }))

describe("ChangeApprovalController", () => {
	// RbacGuard reads this metadata and answers 403 plus a denied Audit Entry
	// when the caller lacks the key: a System Admin, or any role but Super Admin.
	it.each(["list", "approve", "reject", "settings", "setSetting", "approvers"] as const)(
		"requires settings.changes:approve on %s",
		handler => {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ChangeApprovalController.prototype[handler])
			).toEqual(["settings.changes:approve"])
		}
	)
})
