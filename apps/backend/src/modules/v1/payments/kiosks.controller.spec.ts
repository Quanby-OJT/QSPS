import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { KioskController, KioskDevicesController } from "./kiosks.controller"

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))
jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
	ORPCError: class ORPCError extends Error {},
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	AllowAnonymous: () => () => undefined,
	Session: () => () => undefined,
}))
jest.mock("@repo/contracts", () => ({
	KioskPaymentStatusInputSchema: { safeParse: jest.fn() },
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		kiosk: { device: {}, lookup: {}, pay: {}, status: {} },
		kioskDevices: { list: {}, register: {}, revoke: {} },
	},
}))
jest.mock("./kiosks.service", () => ({ KioskService: jest.fn() }))

describe("Kiosk controllers (PAY-9)", () => {
	const required = (handler: (...args: never[]) => unknown) =>
		Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler) as unknown

	it("registers, lists and revokes kiosks only with settings.payment-channels:manage", () => {
		for (const handler of [
			KioskDevicesController.prototype.list,
			KioskDevicesController.prototype.register,
			KioskDevicesController.prototype.revoke,
		]) {
			expect(required(handler)).toEqual(["settings.payment-channels:manage"])
		}
	})

	it("needs no staff permission on the kiosk routes: the device token is checked instead", () => {
		for (const handler of [
			KioskController.prototype.device,
			KioskController.prototype.lookup,
			KioskController.prototype.pay,
			KioskController.prototype.status,
			KioskController.prototype.receipt,
		]) {
			expect(required(handler)).toBeUndefined()
		}
	})
})
