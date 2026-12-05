import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { DemoSmsController } from "./demo-sms.controller"
import { demoSmsControllers } from "./demo-sms.module"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn(), ORPCError: class extends Error {} }))
jest.mock("@/config/api-versions.config", () => ({ v1: { demoSms: {} } }))
jest.mock("@/common/database/database.client", () => ({ db: {} }))

describe("DemoSmsController (RON-289)", () => {
	it("uses the existing users.roles:manage key", () => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, DemoSmsController.prototype.inbox)
		).toEqual(["users.roles:manage"])
	})

	it("registers the inbox route only while DEMO_MODE is on", () => {
		expect(demoSmsControllers({ DEMO_MODE: "true" })).toEqual([DemoSmsController])
		expect(demoSmsControllers({ DEMO_MODE: "1" })).toEqual([DemoSmsController])
		expect(demoSmsControllers({})).toEqual([])
		expect(demoSmsControllers({ DEMO_MODE: "false" })).toEqual([])
	})
})
