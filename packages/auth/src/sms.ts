import { createHmac, randomInt, timingSafeEqual } from "node:crypto"
import { eq } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"
import { smsCodeLimits } from "@repo/db/schema"

import { isDemoMode } from "./demo-mode.js"
import { DEMO_SMS_DEFAULT_SENDER, DemoSmsSender } from "./sms/adapters/demo-sms.sender.js"
import { HttpSmsSender, type SmsSender } from "./sms/adapters/http-sms.sender.js"

export type { SmsSender }
export { DEMO_SMS_DEFAULT_SENDER, DemoSmsSender, isDemoMode }
export const SMS_CODE_TTL_MS = 5 * 60_000
export const SMS_CODE_LIMIT = 3
export const SMS_CODE_WINDOW_MS = 15 * 60_000
export const SMS_VERIFY_ATTEMPTS = 5

export class SmsRateLimitError extends Error {
	constructor() {
		super("Too many SMS code requests. Please try again in 15 minutes.")
	}
}

/** E.164; also accept the Philippine local 09... and 63... formats. */
export function normalizeSmsNumber(input: string): string | null {
	const compact = input.trim().replace(/[\s()-]/g, "")
	const number = /^09\d{9}$/.test(compact)
		? `+63${compact.slice(1)}`
		: /^639\d{9}$/.test(compact)
			? `+${compact}`
			: compact
	return /^\+[1-9]\d{9,14}$/.test(number) ? number : null
}

function digest(secret: string, values: string[]): string {
	if (!secret) throw new Error("SMS signing secret is unavailable")
	return createHmac("sha256", secret).update(JSON.stringify(values)).digest("hex")
}

export function smsDestinationKey(secret: string, mobile: string): string {
	return digest(secret, ["sms-destination", mobile])
}

export function mobileCodeDigest(
	secret: string,
	userId: string,
	mobile: string,
	code: string
): string {
	return digest(secret, ["mobile-verification", userId, mobile, code])
}

export function matchesMobileCode(expected: string, actual: string): boolean {
	const left = Buffer.from(expected, "hex")
	const right = Buffer.from(actual, "hex")
	return left.length === 32 && right.length === 32 && timingSafeEqual(left, right)
}

export function newMobileCode(): string {
	return randomInt(0, 1_000_000).toString().padStart(6, "0")
}

/** Reserve before sending: failure still counts; rows are locked across workers. */
export async function reserveSmsCode(
	db: DBClient,
	secret: string,
	mobile: string,
	userId: string,
	now = new Date()
): Promise<void> {
	const keys = [
		digest(secret, ["sms-rate:number", mobile]),
		digest(secret, ["sms-rate:user", userId]),
	].sort()
	await db.transaction(async tx => {
		for (const key of keys) {
			await tx
				.insert(smsCodeLimits)
				.values({ key, windowStartedAt: now, count: 0 })
				.onConflictDoNothing({ target: smsCodeLimits.key })
			const [row] = await tx
				.select()
				.from(smsCodeLimits)
				.where(eq(smsCodeLimits.key, key))
				.for("update")
			if (!row) throw new Error("SMS rate limiter unavailable")
			const expired = now.getTime() - row.windowStartedAt.getTime() >= SMS_CODE_WINDOW_MS
			if (!expired && row.count >= SMS_CODE_LIMIT) throw new SmsRateLimitError()
			await tx
				.update(smsCodeLimits)
				.set({
					windowStartedAt: expired ? now : row.windowStartedAt,
					count: expired ? 1 : row.count + 1,
				})
				.where(eq(smsCodeLimits.key, key))
		}
	})
}

const SENDER_NAME = /^[A-Za-z0-9 ]{1,11}$/

let demoDb: DBClient | undefined

/**
 * RON-289: the sender mask the demo inbox shows. SMS_SENDER_NAME when it is a
 * valid mask (what the real gateway would show), otherwise "QSPS".
 */
export function demoSmsSenderName(environment: NodeJS.ProcessEnv = process.env): string {
	const sender = environment.SMS_SENDER_NAME?.trim()
	return sender && SENDER_NAME.test(sender) ? sender : DEMO_SMS_DEFAULT_SENDER
}

/**
 * No production sender is assumed. Only the adapter imports provider details.
 *
 * RON-289: with DEMO_MODE on, every message goes to the demo inbox
 * (`demo_sms_messages`) and never to a gateway, even when SMS_PROVIDER is set.
 * With DEMO_MODE off this is unchanged: the HTTP gateway is the only adapter,
 * and without one SMS stays disabled. Callers still reserve with
 * `reserveSmsCode` first, so the send limits apply in both modes.
 */
export function createSmsSender(
	environment: NodeJS.ProcessEnv = process.env,
	db?: Pick<DBClient, "insert">
): SmsSender {
	if (isDemoMode(environment)) {
		// One shared client for the process, opened on the first demo send.
		const target = db ?? (demoDb ??= createDBClient(environment.DATABASE_URL))
		return new DemoSmsSender(target, demoSmsSenderName(environment))
	}
	if (environment.SMS_PROVIDER !== "http") throw new Error("SMS provider is not configured")
	const endpoint = new URL(environment.SMS_API_URL ?? "")
	const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname)
	if (
		endpoint.protocol !== "https:" &&
		!(environment.NODE_ENV !== "production" && loopback && endpoint.protocol === "http:")
	)
		throw new Error("SMS provider requires HTTPS")
	const token = environment.SMS_API_TOKEN?.trim()
	const sender = environment.SMS_SENDER_NAME?.trim()
	if (!token || !sender || !SENDER_NAME.test(sender))
		throw new Error("SMS provider credentials or sender name are missing")
	return new HttpSmsSender(endpoint, token, sender)
}
