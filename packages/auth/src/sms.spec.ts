import { describe, expect, it, vi } from "vitest"

import {
	createSmsSender,
	DemoSmsSender,
	matchesMobileCode,
	mobileCodeDigest,
	normalizeSmsNumber,
	smsDestinationKey,
} from "./sms.js"

describe("SMS code and adapter", () => {
	it("normalizes the same Philippine number to a single destination", () => {
		expect(normalizeSmsNumber("0912 345 6789")).toBe("+639123456789")
		expect(normalizeSmsNumber("639123456789")).toBe("+639123456789")
		expect(normalizeSmsNumber("abc")).toBeNull()
	})
	it("binds verification to user and number", () => {
		const expected = mobileCodeDigest("test-key", "u1", "+639123456789", "123456")
		expect(
			matchesMobileCode(expected, mobileCodeDigest("test-key", "u1", "+639123456789", "123456"))
		).toBe(true)
		expect(
			matchesMobileCode(expected, mobileCodeDigest("test-key", "u2", "+639123456789", "123456"))
		).toBe(false)
		expect(smsDestinationKey("test-key", "+639123456789")).not.toContain("639123456789")
	})
	it("uses configured sender name and refuses non-success responses", async () => {
		const mock = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(new Response(null, { status: 503 }))
		try {
			const sender = createSmsSender({
				SMS_PROVIDER: "http",
				SMS_API_URL: "https://example.test/sms",
				SMS_API_TOKEN: "test",
				SMS_SENDER_NAME: "BOQ",
			})
			await expect(sender.send("+639123456789", "Test reference")).rejects.toThrow("declined")
			expect(mock).toHaveBeenCalledWith(
				expect.any(URL),
				expect.objectContaining({
					body: JSON.stringify({ to: "+639123456789", from: "BOQ", text: "Test reference" }),
				})
			)
		} finally {
			mock.mockRestore()
		}
	})
	it("requires a configured gateway; blocks insecure production endpoints", () => {
		expect(() => createSmsSender({})).toThrow("not configured")
		expect(() =>
			createSmsSender({
				NODE_ENV: "production",
				SMS_PROVIDER: "http",
				SMS_API_URL: "http://localhost:8080",
				SMS_API_TOKEN: "test",
				SMS_SENDER_NAME: "BOQ",
			})
		).toThrow("HTTPS")
	})
})

// RON-289 (TOR R066): the demo adapter records instead of sending.
describe("demo SMS adapter", () => {
	function fakeDb() {
		const values = vi.fn().mockResolvedValue(undefined)
		const insert = vi.fn().mockReturnValue({ values })
		return { db: { insert } as never, insert, values }
	}

	it("with DEMO_MODE on, records the message under the SMS_SENDER_NAME mask and makes no network call", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch")
		const { db, values } = fakeDb()
		try {
			const sender = createSmsSender({ DEMO_MODE: "true", SMS_SENDER_NAME: "BOQ" }, db)
			expect(sender).toBeInstanceOf(DemoSmsSender)
			await sender.send("+639123456789", "Your QSPS sign-in code is 123456.")
			expect(values).toHaveBeenCalledWith({
				recipient: "+639123456789",
				sender: "BOQ",
				body: "Your QSPS sign-in code is 123456.",
			})
			expect(fetchSpy).not.toHaveBeenCalled()
		} finally {
			fetchSpy.mockRestore()
		}
	})

	it("wins over a configured gateway, so demo messages are never sent externally", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch")
		const { db, values } = fakeDb()
		try {
			const sender = createSmsSender(
				{
					DEMO_MODE: "1",
					SMS_PROVIDER: "http",
					SMS_API_URL: "https://example.test/sms",
					SMS_API_TOKEN: "test",
					SMS_SENDER_NAME: "BOQ",
				},
				db
			)
			await sender.send("+639123456789", "Booking confirmed. Reference: QSPS-1")
			expect(values).toHaveBeenCalledTimes(1)
			expect(fetchSpy).not.toHaveBeenCalled()
		} finally {
			fetchSpy.mockRestore()
		}
	})

	it("falls back to the QSPS mask when SMS_SENDER_NAME is missing or not a valid mask", () => {
		const { db } = fakeDb()
		expect((createSmsSender({ DEMO_MODE: "true" }, db) as DemoSmsSender).sender).toBe("QSPS")
		expect(
			(
				createSmsSender(
					{ DEMO_MODE: "true", SMS_SENDER_NAME: "Far too long name" },
					db
				) as DemoSmsSender
			).sender
		).toBe("QSPS")
	})

	// Integration item 6: an OTP for the seeded verified-mobile client (client.mobile@example.test,
	// 0917 000 0104) lands in the demo inbox under the same E.164 number the seed's sample messages use,
	// so filtering the inbox by that client's number shows both.
	it("delivers a sign-in code for the seeded verified-mobile client to the demo inbox", async () => {
		const { db, values } = fakeDb()
		const mobile = normalizeSmsNumber("0917 000 0104")
		expect(mobile).toBe("+639170000104")
		await createSmsSender({ DEMO_MODE: "true" }, db).send(
			mobile ?? "",
			"Your QSPS sign-in code is 123456. Valid for 5 minutes. Do not share it."
		)
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({ recipient: "+639170000104", sender: "QSPS" })
		)
	})

	it("with DEMO_MODE off and no gateway, SMS stays disabled", () => {
		const { db, insert } = fakeDb()
		expect(() => createSmsSender({ DEMO_MODE: "false" }, db)).toThrow("not configured")
		expect(() => createSmsSender({}, db)).toThrow("not configured")
		expect(insert).not.toHaveBeenCalled()
	})
})
