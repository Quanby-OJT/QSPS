import { Logger } from "@nestjs/common"

import { PolicyService } from "./policy.service"

jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	},
}))

jest.mock("@/common/database/database.client", () => ({
	db: {
		select: jest.fn(),
		transaction: jest.fn(),
	},
}))

jest.mock("@/config/env.config", () => ({
	env: {
		BOOKING_HOLD_MINUTES: undefined,
		AUTH_LOCKOUT_THRESHOLD: undefined,
		AUTH_LOCKOUT_MINUTES: undefined,
		AUTH_STAFF_PASSWORD_MAX_AGE_DAYS: undefined,
	},
}))

jest.mock("@repo/auth/auth-policies", () => ({
	setAuthPolicyReader: jest.fn(),
}))

// @repo/contracts' index also loads every oRPC contract, and @orpc/contract is
// ESM-only, which Jest cannot load. PolicyService needs only the registry.
jest.mock("@repo/contracts", () => ({
	...jest.requireActual(
		"../../../../../packages/contracts/src/modules/v1/policies/policies.registry"
	),
	...jest.requireActual(
		"../../../../../packages/contracts/src/modules/v1/change-requests/change-requests.schema"
	),
}))

/** A service whose stored values are `values`, with no database or Redis. */
function serviceWith(values: Record<string, unknown>): PolicyService {
	const service = new PolicyService({} as never, {} as never)
	jest
		.spyOn(
			service as unknown as { storedValues: () => Promise<Map<string, unknown>> },
			"storedValues"
		)
		.mockResolvedValue(new Map(Object.entries(values)))
	return service
}

describe("PolicyService.mobileMinVersion (MOB-6)", () => {
	beforeEach(() => {
		jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)
	})

	afterEach(() => {
		jest.restoreAllMocks()
	})

	it("allows every build and shows no store link until BOQ sets them", async () => {
		await expect(serviceWith({}).mobileMinVersion()).resolves.toEqual({
			android: { minBuild: 1, storeUrl: null },
			ios: { minBuild: 1, storeUrl: null },
		})
	})

	it("answers with the stored build numbers and store links", async () => {
		const service = serviceWith({
			"mobile.min_build_android": 12,
			"mobile.min_build_ios": 9,
			"mobile.android_store_url": "https://play.google.com/store/apps/details?id=ph.gov.boq.qsps",
			"mobile.ios_store_url": "https://apps.apple.com/ph/app/qsps/id123456789",
		})

		await expect(service.mobileMinVersion()).resolves.toEqual({
			android: {
				minBuild: 12,
				storeUrl: "https://play.google.com/store/apps/details?id=ph.gov.boq.qsps",
			},
			ios: { minBuild: 9, storeUrl: "https://apps.apple.com/ph/app/qsps/id123456789" },
		})
	})

	it("treats a blank link as not set", async () => {
		const service = serviceWith({ "mobile.android_store_url": "" })

		await expect(service.mobileMinVersion()).resolves.toMatchObject({
			android: { storeUrl: null },
		})
	})

	it("falls back to the default for a stored value the registry no longer allows", async () => {
		const service = serviceWith({
			"mobile.min_build_ios": 0,
			"mobile.ios_store_url": "not a link",
		})

		await expect(service.mobileMinVersion()).resolves.toMatchObject({
			ios: { minBuild: 1, storeUrl: null },
		})
	})
})
