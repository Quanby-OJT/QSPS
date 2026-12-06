import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { StaffBookingsController } from "./staff-bookings.controller"

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))
jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	Session: () => () => undefined,
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		staffBookings: {
			lookup: {},
			slots: {},
			reschedule: {},
			reinstate: {},
			cancel: {},
			markPaid: {},
		},
	},
}))
// The interceptor and the service reach the database; these tests only check
// the controller's permission metadata.
jest.mock("@/shared/interceptors/idempotency.interceptor", () => ({
	IdempotencyInterceptor: class IdempotencyInterceptor {},
}))
jest.mock("./staff-bookings.service", () => ({ StaffBookingsService: jest.fn() }))

const ROUTES: [keyof StaffBookingsController, string][] = [
	["lookup", "bookings.all:read"],
	["slots", "bookings.all:reschedule"],
	["reschedule", "bookings.all:reschedule"],
	["reinstate", "bookings.all:override"],
	["cancel", "bookings.all:override"],
	// RON-292 (R210): a user without bookings.all:override is refused (403) by RbacGuard.
	["markPaid", "bookings.all:override"],
]

describe("StaffBookingsController permissions (BKG-8)", () => {
	// RbacGuard reads this metadata: 403 plus a denied audit entry without the
	// key, 401 without a session (rbac.guard.spec.ts).
	it.each(ROUTES)("%s requires %s", (route, key) => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, StaffBookingsController.prototype[route])
		).toEqual([key])
	})
})
