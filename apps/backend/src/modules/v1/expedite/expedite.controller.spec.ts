import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { ExpediteController } from "./expedite.controller"

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))
jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
	ORPCError: class ORPCError extends Error {},
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	Session: () => () => undefined,
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		expedite: {
			settings: {},
			policies: {},
			form: {},
			upload: {},
			mine: {},
			request: {},
			queue: {},
			slots: {},
			approve: {},
			reject: {},
		},
	},
}))
// The interceptor and the services reach the database; these tests only check
// the controller's permission metadata.
jest.mock("@/shared/interceptors/idempotency.interceptor", () => ({
	IdempotencyInterceptor: class IdempotencyInterceptor {},
}))
jest.mock("./expedite.service", () => ({ ExpediteService: jest.fn() }))
jest.mock("../policies/policy-documents.service", () => ({ PolicyDocumentService: jest.fn() }))
jest.mock("../forms/form-submissions.service", () => ({ FormSubmissionService: jest.fn() }))
jest.mock("../forms/form-uploads.service", () => ({ FormUploadService: jest.fn() }))

const CLIENT_ROUTES = ["settings", "policies", "form", "upload", "mine", "request"] as const
const STAFF_ROUTES = ["queue", "slots", "approve", "reject", "document"] as const

describe("ExpediteController permissions (BKG-6)", () => {
	// RbacGuard reads this metadata: 403 plus a denied audit entry without the
	// key, 401 without a session (rbac.guard.spec.ts).
	it.each(CLIENT_ROUTES)("requires bookings.expedite:request for %s", route => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ExpediteController.prototype[route])
		).toEqual(["bookings.expedite:request"])
	})

	it.each(STAFF_ROUTES)("requires bookings.expedite:approve for %s", route => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ExpediteController.prototype[route])
		).toEqual(["bookings.expedite:approve"])
	})
})
