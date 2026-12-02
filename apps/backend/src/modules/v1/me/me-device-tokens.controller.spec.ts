import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { MeDeviceTokensController } from "./me-device-tokens.controller"
import type { MeDeviceTokensService } from "./me-device-tokens.service"

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))

/** What the next oRPC handler call receives as its `{ input }`. */
let handlerInput: unknown

jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({
		handler: jest.fn((fn: (options: { input: unknown }) => unknown) => fn({ input: handlerInput })),
	})),
	ORPCError: class ORPCError extends Error {
		constructor(
			public code: string,
			options?: { message?: string }
		) {
			super(options?.message ?? code)
		}
	},
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({
	v1: { me: { registerDeviceToken: {}, removeDeviceToken: {} } },
}))
jest.mock("./me-device-tokens.service", () => ({ MeDeviceTokensService: jest.fn() }))

describe("MeDeviceTokensController (MOB-5)", () => {
	const service = {
		register: jest.fn().mockResolvedValue({ ok: true }),
		remove: jest.fn().mockResolvedValue({ ok: true }),
	}
	const controller = new MeDeviceTokensController(service as unknown as MeDeviceTokensService)
	const session = { user: { id: "client-1" } } as never

	beforeEach(() => jest.clearAllMocks())

	it.each(["register", "remove"] as const)("%s requires account.profile:manage", route => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, MeDeviceTokensController.prototype[route])
		).toEqual(["account.profile:manage"])
	})

	it("registers the phone for the signed-in user only", async () => {
		handlerInput = { platform: "android", token: "token-0123456789abcdef" }
		await controller.register(session)
		expect(service.register).toHaveBeenCalledWith("client-1", "android", "token-0123456789abcdef")
	})

	it("removes the phone from the signed-in user only", async () => {
		handlerInput = { token: "token-0123456789abcdef" }
		await controller.remove(session)
		expect(service.remove).toHaveBeenCalledWith("client-1", "token-0123456789abcdef")
	})

	it("refuses without a session", async () => {
		handlerInput = { token: "token-0123456789abcdef" }
		await expect(controller.remove(undefined)).rejects.toThrow("Authentication required")
		expect(service.remove).not.toHaveBeenCalled()
	})
})
