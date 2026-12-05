import { RbacService } from "@/common/rbac/rbac.service"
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
// The real catalog, so the RON-256 test below checks the keys that ship.
jest.mock("@repo/contracts", () => {
	const catalog = jest.requireActual<Record<string, unknown>>(
		"../../../../../../packages/contracts/src/modules/v1/rbac/rbac.catalog"
	)
	return {
		ADMIN_ROLE: catalog.ADMIN_ROLE,
		PERMISSION_NAMES: catalog.PERMISSION_NAMES,
		KioskPaymentStatusInputSchema: { safeParse: jest.fn() },
	}
})
jest.mock("@/common/database/database.client", () => ({ db: {} }))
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

	// RON-256: kiosks have their own key; payment-channels:manage alone no longer reaches them.
	it("registers, lists and revokes kiosks only with settings.kiosks:manage", () => {
		for (const handler of [
			KioskDevicesController.prototype.list,
			KioskDevicesController.prototype.register,
			KioskDevicesController.prototype.revoke,
		]) {
			expect(required(handler)).toEqual(["settings.kiosks:manage"])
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

	// RON-256 AC2: the two keys no longer stand in for each other.
	describe("settings.kiosks:manage vs settings.payment-channels:manage", () => {
		const kioskKey = required(KioskDevicesController.prototype.register) as string[]

		function rbacFor(permissionNames: string[]) {
			const cache = {
				get: jest.fn(() => ({
					roleNames: new Set<string>(),
					permissionNames: new Set(permissionNames),
				})),
				set: jest.fn(),
				invalidate: jest.fn(),
			}
			return new RbacService(cache as never, { record: jest.fn() } as never)
		}

		it("refuses kiosk management to a role with payment channels but not kiosks", async () => {
			const rbac = rbacFor(["settings.payment-channels:manage"])
			await expect(rbac.getMissingPermissions("user-1", kioskKey)).resolves.toEqual([
				"settings.kiosks:manage",
			])
		})

		it("allows kiosk management, but not payment channels, with only the kiosks key", async () => {
			const rbac = rbacFor(["settings.kiosks:manage"])
			await expect(rbac.getMissingPermissions("user-1", kioskKey)).resolves.toEqual([])
			await expect(rbac.hasPermission("user-1", "settings.payment-channels:manage")).resolves.toBe(
				false
			)
		})
	})
})
