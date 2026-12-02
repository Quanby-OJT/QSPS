import { Logger } from "@nestjs/common"
import { generateKeyPairSync } from "node:crypto"

import { createPushSender, DevPushSender } from "./configured.push-sender"
import { FcmPushSender } from "./fcm.push-sender"

describe("createPushSender (MOB-5)", () => {
	const pem = generateKeyPairSync("rsa", { modulusLength: 2048 })
		.privateKey.export({ type: "pkcs8", format: "pem" })
		.toString()

	it("uses the development sender when no provider is set outside production", () => {
		expect(createPushSender({ NODE_ENV: "development" })).toBeInstanceOf(DevPushSender)
	})

	it("refuses to run without a provider in production", () => {
		expect(() => createPushSender({ NODE_ENV: "production" })).toThrow(
			"Push provider is not configured"
		)
	})

	it("refuses an unknown provider", () => {
		expect(() => createPushSender({ PUSH_PROVIDER: "other" })).toThrow("not supported")
	})

	it("refuses Firebase without the service account", () => {
		expect(() => createPushSender({ PUSH_PROVIDER: "fcm", FCM_PROJECT_ID: "qsps-test" })).toThrow(
			"Push provider credentials are missing"
		)
	})

	it("builds the Firebase sender, accepting a key kept on one line with \\n", () => {
		const sender = createPushSender({
			PUSH_PROVIDER: "fcm",
			FCM_PROJECT_ID: "qsps-test",
			FCM_CLIENT_EMAIL: "push@qsps-test.iam.gserviceaccount.com",
			FCM_PRIVATE_KEY: pem.replace(/\n/g, "\\n"),
		})
		expect(sender).toBeInstanceOf(FcmPushSender)
	})

	it("the development sender sends nothing and reports success", async () => {
		const log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined)
		await expect(
			new DevPushSender().send("token-never-logged", {
				title: "t",
				body: "b",
				data: { template: "booking_confirmed" },
			})
		).resolves.toBe("sent")
		expect(log).toHaveBeenCalledWith(expect.not.stringContaining("token-never-logged"))
		log.mockRestore()
	})
})
