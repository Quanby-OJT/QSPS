import { createVerify, generateKeyPairSync } from "node:crypto"

import { FcmPushSender, isInvalidTokenError, PushDeliveryError } from "./fcm.push-sender"
import type { PushMessage } from "./push-sender"

describe("FcmPushSender (MOB-5)", () => {
	const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
	const credentials = {
		projectId: "qsps-test",
		clientEmail: "push@qsps-test.iam.gserviceaccount.com",
		privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
	}
	const message: PushMessage = {
		title: "Payment received",
		body: "We received your payment. Your e-Receipt is ready. Reference: QSPS-261202-ABC123",
		data: { template: "payment_received", bookingId: "41" },
	}

	function json(status: number, body: unknown): Response {
		return new Response(JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		})
	}

	function fcmError(status: number, errorCode: string, text = "error") {
		return json(status, {
			error: {
				code: status,
				message: text,
				status: errorCode,
				details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode }],
			},
		})
	}

	function sender(responses: Response[], now = () => 1_800_000_000_000) {
		const fetchMock = jest.fn()
		for (const response of responses) fetchMock.mockResolvedValueOnce(response)
		return { fetchMock, push: new FcmPushSender(credentials, fetchMock as typeof fetch, now) }
	}

	const signedIn = () => json(200, { access_token: "access-1", expires_in: 3600 })

	it("signs in with a service-account JWT, then sends to the token through FCM v1", async () => {
		const { fetchMock, push } = sender([signedIn(), json(200, { name: "projects/x/messages/1" })])

		await expect(push.send("device-token-1", message)).resolves.toBe("sent")

		const [tokenUrl, tokenInit] = fetchMock.mock.calls[0] as [string, RequestInit]
		expect(tokenUrl).toBe("https://oauth2.googleapis.com/token")
		const assertion = new URLSearchParams(String(tokenInit.body)).get("assertion") ?? ""
		const [header, claims, signature] = assertion.split(".")
		const verify = createVerify("RSA-SHA256")
		verify.update(`${header}.${claims}`)
		expect(verify.verify(publicKey, Buffer.from(signature ?? "", "base64url"))).toBe(true)
		expect(JSON.parse(Buffer.from(claims ?? "", "base64url").toString())).toMatchObject({
			iss: credentials.clientEmail,
			scope: "https://www.googleapis.com/auth/firebase.messaging",
		})

		const [sendUrl, sendInit] = fetchMock.mock.calls[1] as [string, RequestInit]
		expect(sendUrl).toBe("https://fcm.googleapis.com/v1/projects/qsps-test/messages:send")
		expect((sendInit.headers as Record<string, string>).Authorization).toBe("Bearer access-1")
		expect(JSON.parse(String(sendInit.body))).toEqual({
			message: {
				token: "device-token-1",
				notification: { title: message.title, body: message.body },
				data: message.data,
				android: { priority: "high", notification: { channel_id: "basic_channel" } },
				apns: { payload: { aps: { sound: "default" } } },
			},
		})
	})

	it("reuses the access token until it is about to expire", async () => {
		let clock = 1_800_000_000_000
		const { fetchMock, push } = sender(
			[signedIn(), json(200, {}), json(200, {}), signedIn(), json(200, {})],
			() => clock
		)

		await push.send("a", message)
		await push.send("b", message)
		clock += 3600 * 1000
		await push.send("c", message)

		const urls = fetchMock.mock.calls.map(call => String(call[0]))
		expect(urls.filter(url => url.includes("oauth2"))).toHaveLength(2)
	})

	it.each([
		["UNREGISTERED", 404],
		["SENDER_ID_MISMATCH", 403],
	])("reports the token invalid on %s", async (code, status) => {
		const { push } = sender([signedIn(), fcmError(status, code)])
		await expect(push.send("dead-token", message)).resolves.toBe("invalid")
	})

	it("reports the token invalid when FCM says the registration token is not valid", async () => {
		const { push } = sender([
			signedIn(),
			fcmError(
				400,
				"INVALID_ARGUMENT",
				"The registration token is not a valid FCM registration token"
			),
		])
		await expect(push.send("bad-token", message)).resolves.toBe("invalid")
	})

	it("throws a retryable error that names the code but never the token", async () => {
		const { push } = sender([signedIn(), fcmError(503, "UNAVAILABLE")])
		const failure = push.send("device-token-1", message)
		await expect(failure).rejects.toThrow(PushDeliveryError)
		await expect(failure).rejects.toThrow("UNAVAILABLE")
		await expect(failure).rejects.not.toThrow("device-token-1")
	})

	it("signs in again after the push service refuses the access token", async () => {
		const { fetchMock, push } = sender([signedIn(), json(401, {}), signedIn(), json(200, {})])
		await expect(push.send("t", message)).rejects.toThrow(PushDeliveryError)
		await expect(push.send("t", message)).resolves.toBe("sent")
		expect(fetchMock.mock.calls.filter(call => String(call[0]).includes("oauth2"))).toHaveLength(2)
	})

	it("fails the send when the service account cannot sign in", async () => {
		const { push } = sender([json(400, { error: "invalid_grant" })])
		await expect(push.send("t", message)).rejects.toThrow("AUTH_HTTP_400")
	})

	it("does not treat a malformed message as a dead token", () => {
		expect(
			isInvalidTokenError(400, {
				error: { status: "INVALID_ARGUMENT", message: "Invalid value at 'message.data'" },
			})
		).toBe(false)
	})
})
