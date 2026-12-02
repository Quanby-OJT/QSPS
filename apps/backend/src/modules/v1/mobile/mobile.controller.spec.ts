import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { MobileController } from "./mobile.controller"

// Jest cannot load these ESM packages; the decorators under test are Nest's own.
jest.mock("@thallesp/nestjs-better-auth", () => ({
	AllowAnonymous: () => () => undefined,
}))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
// `handler` hands back the function it is given, so the test can call it.
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (fn: () => unknown) => fn }),
}))
jest.mock("@/config/api-versions.config", () => ({ v1: { mobile: {} } }))
jest.mock("@/common/policy/policy.service", () => ({ PolicyService: class {} }))

describe("MOB-6 min-version route", () => {
	it("needs no permission, so the app can ask before anyone signs in", () => {
		const required: unknown = Reflect.getMetadata(
			REQUIRED_PERMISSIONS_KEY,
			MobileController.prototype.minVersion
		)
		expect(required).toBeUndefined()
	})

	it("answers with what the policy service reads", async () => {
		const answer = {
			android: { minBuild: 7, storeUrl: null },
			ios: { minBuild: 3, storeUrl: "https://apps.apple.com/ph/app/example/id1" },
		}
		const policyService = { mobileMinVersion: jest.fn().mockResolvedValue(answer) }
		const controller = new MobileController(policyService as never)

		const run = (await controller.minVersion()) as unknown as () => Promise<unknown>

		await expect(run()).resolves.toEqual(answer)
		expect(policyService.mobileMinVersion).toHaveBeenCalledTimes(1)
	})
})
