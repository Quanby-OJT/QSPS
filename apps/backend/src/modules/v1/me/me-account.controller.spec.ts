import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { MeAccountController, signedInRecently } from "./me-account.controller"

const verifyPassword = jest.fn()

// Jest cannot load these ESM packages; the decorators under test are Nest's own.
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	// `handler` hands back the function it is given, so the test can call it.
	implement: () => ({ handler: (fn: unknown) => fn }),
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	},
}))
jest.mock("@/config/api-versions.config", () => ({ v1: { me: {} } }))
jest.mock("@/shared/decorators/strict-throttle.decorator", () => ({
	StrictThrottle: () => () => undefined,
}))
jest.mock("@repo/auth", () => ({ getAuth: () => ({ api: { verifyPassword } }) }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: () => ({}) }))
jest.mock("./me-account.service", () => ({
	MeAccountService: class {},
	RECENT_SIGN_IN_MINUTES: 10,
}))

type Handler = (args: { input: { confirm: "DELETE"; password?: string } }) => Promise<unknown>

const MINUTE = 60_000

function controllerWith(hasPassword: boolean) {
	const account = {
		hasPassword: jest.fn().mockResolvedValue(hasPassword),
		deleteOwnAccount: jest.fn().mockResolvedValue({ deleted: true }),
	}
	return { account, controller: new MeAccountController(account as never) }
}

function session(createdAt: Date) {
	return { user: { id: "client-1" }, session: { createdAt } } as never
}

async function run(controller: MeAccountController, sessionValue: never, password?: string) {
	const handler = (await controller.deleteAccount(
		{ headers: {} } as never,
		sessionValue
	)) as unknown as Handler
	return handler({ input: { confirm: "DELETE", password } })
}

describe("AUTH-5 delete my account", () => {
	beforeEach(() => verifyPassword.mockReset())

	it("needs account.profile:manage on both routes", () => {
		for (const route of ["deleteAccount", "accountDeletionInfo"] as const) {
			const required: unknown = Reflect.getMetadata(
				REQUIRED_PERMISSIONS_KEY,
				MeAccountController.prototype[route]
			)
			expect(required).toContain("account.profile:manage")
		}
	})

	it("counts a sign-in as recent for 10 minutes", () => {
		const now = Date.now()
		expect(signedInRecently(undefined, now)).toBe(false)
		expect(signedInRecently(new Date(now - 5 * MINUTE), now)).toBe(true)
		expect(signedInRecently(new Date(now - 10 * MINUTE), now)).toBe(true)
		expect(signedInRecently(new Date(now - 11 * MINUTE), now)).toBe(false)
	})

	it("asks for the password when the account has one", async () => {
		const { account, controller } = controllerWith(true)
		await expect(run(controller, session(new Date()))).rejects.toThrow("Enter your password")
		expect(account.deleteOwnAccount).not.toHaveBeenCalled()
	})

	it("refuses a wrong password", async () => {
		verifyPassword.mockRejectedValue(new Error("INVALID_PASSWORD"))
		const { account, controller } = controllerWith(true)
		await expect(run(controller, session(new Date()), "wrong")).rejects.toThrow(
			"Your password is incorrect"
		)
		expect(account.deleteOwnAccount).not.toHaveBeenCalled()
	})

	it("deletes after the right password", async () => {
		verifyPassword.mockResolvedValue({ status: true })
		const { account, controller } = controllerWith(true)
		await expect(run(controller, session(new Date()), "right")).resolves.toEqual({ deleted: true })
		expect(account.deleteOwnAccount).toHaveBeenCalledWith("client-1")
	})

	it("lets an SMS-only account delete only right after signing in", async () => {
		const old = controllerWith(false)
		await expect(run(old.controller, session(new Date(Date.now() - 30 * MINUTE)))).rejects.toThrow(
			"sign in again"
		)
		expect(old.account.deleteOwnAccount).not.toHaveBeenCalled()

		const fresh = controllerWith(false)
		await expect(run(fresh.controller, session(new Date()))).resolves.toEqual({ deleted: true })
	})
})
