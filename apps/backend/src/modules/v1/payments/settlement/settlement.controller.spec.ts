import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { SettlementController } from "./settlement.controller"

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
		settlements: {
			list: {},
			get: {},
			report: {},
			import: {},
			resolveLine: {},
			generateDemo: {},
		},
	},
}))
jest.mock("./settlement.service", () => ({ SettlementService: jest.fn() }))

const permissionsOf = (method: keyof SettlementController) =>
	Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, SettlementController.prototype[method]) as unknown

describe("SettlementController permissions (RON-287)", () => {
	// RbacGuard reads this metadata: 403 plus a denied audit entry without the key.
	it.each(["list", "get", "report"] as const)(
		"%s needs payments.reconciliation:read (Auditor read-only)",
		method => {
			expect(permissionsOf(method)).toEqual(["payments.reconciliation:read"])
		}
	)

	it.each(["import", "resolveLine", "generateDemo"] as const)(
		"%s needs payments.deposits:verify",
		method => {
			expect(permissionsOf(method)).toEqual(["payments.deposits:verify"])
		}
	)
})
