import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"
import { describe, expect, it } from "vitest"

import { buildAuthPlugins } from "./auth-plugins.js"
import { DEMO_TWO_FACTOR_OTP } from "./demo-mode.js"

/**
 * The Email / SMS two-step code end to end, through Better Auth's own
 * send-otp and verify-otp endpoints on an in-memory database: with the demo
 * code set the code is always 123456; without it, a random code is sent and
 * 123456 is refused.
 */

const PASSWORD = "Demo-Password-123!"

function cookieHeader(response: Response): string {
	return response.headers
		.getSetCookie()
		.map(cookie => cookie.split(";")[0])
		.join("; ")
}

async function startTwoFactorChallenge(fixedTwoFactorOtp: string | undefined) {
	type Row = Record<string, unknown>
	const db: { user: Row[]; session: Row[]; account: Row[]; verification: Row[]; twoFactor: Row[] } =
		{
			user: [],
			session: [],
			account: [],
			verification: [],
			twoFactor: [],
		}
	const sent: string[] = []
	const auth = betterAuth({
		baseURL: "http://localhost:3000",
		secret: "test-secret-that-is-long-enough-for-better-auth-0123456789",
		database: memoryAdapter(db),
		emailAndPassword: { enabled: true },
		plugins: buildAuthPlugins(false, {
			fixedTwoFactorOtp,
			sendTwoFactorOtp: async ({ otp }) => {
				sent.push(otp)
			},
		}),
	})

	const email = "officer@example.test"
	await auth.api.signUpEmail({ body: { email, password: PASSWORD, name: "Officer" } })
	const user = db.user[0]!
	user.twoFactorEnabled = true
	db.twoFactor.push({ id: "tf-1", userId: user.id, secret: "unused", backupCodes: "unused" })

	const signIn = await auth.api.signInEmail({
		body: { email, password: PASSWORD },
		asResponse: true,
	})
	const signInBody = (await signIn.json()) as { twoFactorRedirect?: boolean }
	expect(signInBody.twoFactorRedirect).toBe(true)
	const headers = new Headers({ cookie: cookieHeader(signIn) })

	await auth.api.sendTwoFactorOTP({ headers, body: {} })
	expect(sent).toHaveLength(1)

	const otpRow = db.verification.find(row => String(row.identifier).startsWith("2fa-otp-"))
	const storedOtp = String(otpRow?.value ?? "").split(":")[0]

	async function verify(code: string): Promise<number> {
		const response = await auth.api.verifyTwoFactorOTP({
			headers,
			body: { code },
			asResponse: true,
		})
		return response.status
	}

	return { sentOtp: sent[0]!, storedOtp, verify }
}

describe("Email / SMS two-step code", () => {
	it("is always 123456 when the demo code is set: sent, stored and accepted", async () => {
		const challenge = await startTwoFactorChallenge(DEMO_TWO_FACTOR_OTP)

		expect(challenge.sentOtp).toBe("123456")
		expect(challenge.storedOtp).toBe("123456")
		expect(await challenge.verify("654321")).not.toBe(200)
		expect(await challenge.verify("123456")).toBe(200)
	})

	it("is random and stored encrypted when the demo code is not set; 123456 is refused", async () => {
		const challenge = await startTwoFactorChallenge(undefined)

		expect(challenge.sentOtp).toMatch(/^\d{6}$/)
		// Encrypted at rest: never the code itself.
		expect(challenge.storedOtp).not.toBe(challenge.sentOtp)
		expect(challenge.storedOtp).not.toBe("123456")
		if (challenge.sentOtp !== "123456") {
			expect(await challenge.verify("123456")).not.toBe(200)
		}
		expect(await challenge.verify(challenge.sentOtp)).toBe(200)
	})
})
