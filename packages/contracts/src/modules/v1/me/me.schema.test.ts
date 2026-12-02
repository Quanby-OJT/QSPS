import { describe, expect, it } from "vitest"

import {
	MePermissionsSchema,
	RegisterDeviceTokenSchema,
	RemoveDeviceTokenSchema,
	type MePermissions,
} from "./me.schema"

describe("MePermissionsSchema", () => {
	it("parses current-user roles and permissions", () => {
		const result: MePermissions = MePermissionsSchema.parse({
			roles: ["Cashier", "Client"],
			permissions: ["payments.onsite:collect", "bookings.all:read"],
		})

		expect(result.roles).toEqual(["Cashier", "Client"])
		expect(result.permissions).toEqual(["payments.onsite:collect", "bookings.all:read"])
	})

	it("allows an admin role without expanded permissions", () => {
		const result = MePermissionsSchema.parse({
			roles: ["Super Admin"],
			permissions: [],
		})

		expect(result).toEqual({ roles: ["Super Admin"], permissions: [] })
	})

	it("allows custom non-catalog role names from the database", () => {
		const result = MePermissionsSchema.parse({
			roles: ["Owner"],
			permissions: [],
		})

		expect(result.roles).toEqual(["Owner"])
	})

	it("rejects non-catalog permission names", () => {
		const result = MePermissionsSchema.safeParse({
			roles: ["Owner"],
			permissions: ["billing:read"],
		})

		expect(result.success).toBe(false)
	})
})

describe("push token schemas (MOB-5)", () => {
	const token = "dGVzdC10b2tlbg:APA91bHun4MxP5egoKMwt2KZFBaFUH-1RYqx"

	it("accepts an Android or iOS token", () => {
		expect(RegisterDeviceTokenSchema.parse({ platform: "android", token })).toEqual({
			platform: "android",
			token,
		})
		expect(RegisterDeviceTokenSchema.parse({ platform: "ios", token: ` ${token} ` }).token).toBe(
			token
		)
	})

	it("refuses another platform, a short value and spaces inside a token", () => {
		expect(RegisterDeviceTokenSchema.safeParse({ platform: "web", token }).success).toBe(false)
		expect(RemoveDeviceTokenSchema.safeParse({ token: "short" }).success).toBe(false)
		expect(RemoveDeviceTokenSchema.safeParse({ token: `${token} ${token}` }).success).toBe(false)
	})
})
