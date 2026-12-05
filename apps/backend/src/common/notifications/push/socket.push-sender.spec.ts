import type { RealtimeGateway } from "@/common/realtime/realtime.gateway"

import { isSocketPush } from "./push-sender"
import { SocketPushSender } from "./socket.push-sender"

jest.mock("@/common/realtime/realtime.gateway", () => ({ NOTIFICATION_EVENT: "notification" }))

describe("SocketPushSender", () => {
	const emitToUser = jest.fn()
	const sender = new SocketPushSender({ emitToUser } as unknown as RealtimeGateway)
	const message = {
		title: "Payment received",
		body: "Reference: REF-ABC",
		data: { template: "payment_received", referenceNumber: "REF-ABC", paymentId: "20" },
	}

	beforeEach(() => emitToUser.mockReset())

	it("emits the notification event to the user's room with the deep-link data", async () => {
		emitToUser.mockResolvedValue(true)
		await expect(sender.sendToUser("client-1", message)).resolves.toBe("sent")
		expect(emitToUser).toHaveBeenCalledWith("client-1", "notification", {
			title: "Payment received",
			body: "Reference: REF-ABC",
			template: "payment_received",
			data: message.data,
		})
	})

	it("answers offline when the user has no connected app", async () => {
		emitToUser.mockResolvedValue(false)
		await expect(sender.sendToUser("client-1", message)).resolves.toBe("offline")
	})

	it("is never addressed by device token", async () => {
		await expect(sender.send()).rejects.toThrow("per user")
	})
})

describe("isSocketPush", () => {
	it("is on only for PUSH_PROVIDER=socket", () => {
		expect(isSocketPush({ PUSH_PROVIDER: "socket" } as NodeJS.ProcessEnv)).toBe(true)
		expect(isSocketPush({ PUSH_PROVIDER: " Socket " } as NodeJS.ProcessEnv)).toBe(true)
		expect(isSocketPush({ PUSH_PROVIDER: "fcm" } as NodeJS.ProcessEnv)).toBe(false)
		expect(isSocketPush({} as NodeJS.ProcessEnv)).toBe(false)
	})
})
