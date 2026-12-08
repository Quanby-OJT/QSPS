import nodemailer from "nodemailer"
import { describe, expect, it, vi } from "vitest"

import {
	createSmsSender,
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
	it("mailpit provider emails the SMS to <digits>@sms.local; refuses production", async () => {
		const sendMail = vi.fn().mockResolvedValue({})
		const spy = vi.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail } as never)
		try {
			const env = { SMS_PROVIDER: "mailpit", SMTP_HOST: "127.0.0.1", SMTP_PORT: "1025" }
			await createSmsSender(env).send("+639170000001", "Code 123456")
			expect(sendMail).toHaveBeenCalledWith(
				expect.objectContaining({
					to: "639170000001@sms.local",
					subject: "SMS to +639170000001",
					text: "Code 123456",
				})
			)
			expect(() => createSmsSender({ ...env, NODE_ENV: "production" })).toThrow("local development")
			expect(() => createSmsSender({ SMS_PROVIDER: "mailpit" })).toThrow("SMTP_HOST")
		} finally {
			spy.mockRestore()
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
