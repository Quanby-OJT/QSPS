import { createSign } from "node:crypto"

import type { PushMessage, PushResult, PushSender } from "./push-sender"

const TOKEN_URL = "https://oauth2.googleapis.com/token"
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
/** The Android channel the app creates at start-up (NotificationService). */
const ANDROID_CHANNEL_ID = "basic_channel"
const TIMEOUT_MS = 10_000

/** FCM error codes that mean the token will never work again. */
const INVALID_TOKEN_CODES = new Set(["UNREGISTERED", "SENDER_ID_MISMATCH"])

export interface FcmCredentials {
	projectId: string
	clientEmail: string
	/** PEM private key of the service account. */
	privateKey: string
}

/** Thrown for a send worth retrying. The message never quotes the token. */
export class PushDeliveryError extends Error {
	constructor(readonly code: string) {
		super(`Push service declined the message (${code})`)
		this.name = "PushDeliveryError"
	}
}

function base64Url(value: string | Buffer): string {
	return Buffer.from(value).toString("base64url")
}

type FcmErrorBody = {
	error?: {
		status?: string
		message?: string
		details?: { "@type"?: string; "errorCode"?: string }[]
	}
}

/** The FCM error code of a refused send, e.g. `UNREGISTERED`, or the HTTP status. */
export function fcmErrorCode(status: number, body: unknown): string {
	const error = (body as FcmErrorBody | null)?.error
	const detail = error?.details?.find(item => typeof item?.errorCode === "string")?.errorCode
	return detail ?? error?.status ?? `HTTP_${status}`
}

/**
 * Whether a refused send means the token is dead. `INVALID_ARGUMENT` also
 * covers a malformed message, so it only counts when FCM says the token
 * itself is not valid; the message is built here and is always well formed.
 */
export function isInvalidTokenError(status: number, body: unknown): boolean {
	const code = fcmErrorCode(status, body)
	if (INVALID_TOKEN_CODES.has(code)) return true
	if (status === 404) return true
	const message = (body as FcmErrorBody | null)?.error?.message ?? ""
	return code === "INVALID_ARGUMENT" && /registration token/i.test(message)
}

/**
 * Firebase Cloud Messaging over the HTTP v1 API (MOB-5), Android and iOS.
 *
 * Signs in as a Google service account with a short-lived OAuth token (a
 * self-signed JWT exchanged at Google's token endpoint) and caches it until a
 * minute before it expires. No Firebase SDK is needed on the server.
 */
export class FcmPushSender implements PushSender {
	private accessToken: { value: string; expiresAt: number } | undefined

	constructor(
		private readonly credentials: FcmCredentials,
		private readonly fetchImpl: typeof fetch = fetch,
		private readonly now: () => number = Date.now
	) {}

	async send(token: string, message: PushMessage): Promise<PushResult> {
		const accessToken = await this.token()
		const response = await this.fetchImpl(
			`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.credentials.projectId)}/messages:send`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Authorization": `Bearer ${accessToken}`,
				},
				body: JSON.stringify({
					message: {
						token,
						notification: { title: message.title, body: message.body },
						data: message.data,
						android: {
							priority: "high",
							notification: { channel_id: ANDROID_CHANNEL_ID },
						},
						apns: { payload: { aps: { sound: "default" } } },
					},
				}),
				redirect: "error",
				signal: AbortSignal.timeout(TIMEOUT_MS),
			}
		)

		if (response.ok) return "sent"

		const body: unknown = await response.json().catch(() => null)
		if (isInvalidTokenError(response.status, body)) return "invalid"
		// An expired or revoked access token: sign in again on the retry.
		if (response.status === 401) this.accessToken = undefined
		throw new PushDeliveryError(fcmErrorCode(response.status, body))
	}

	private async token(): Promise<string> {
		const now = this.now()
		if (this.accessToken && this.accessToken.expiresAt > now) return this.accessToken.value

		const issuedAt = Math.floor(now / 1000)
		const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))
		const claims = base64Url(
			JSON.stringify({
				iss: this.credentials.clientEmail,
				scope: FCM_SCOPE,
				aud: TOKEN_URL,
				iat: issuedAt,
				exp: issuedAt + 3600,
			})
		)
		const signer = createSign("RSA-SHA256")
		signer.update(`${header}.${claims}`)
		const signature = signer.sign(this.credentials.privateKey).toString("base64url")

		const response = await this.fetchImpl(TOKEN_URL, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
				assertion: `${header}.${claims}.${signature}`,
			}).toString(),
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		})
		if (!response.ok) throw new PushDeliveryError(`AUTH_HTTP_${response.status}`)

		const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown }
		if (typeof body.access_token !== "string") throw new PushDeliveryError("AUTH_NO_TOKEN")
		const lifetime = typeof body.expires_in === "number" ? body.expires_in : 3600
		this.accessToken = {
			value: body.access_token,
			expiresAt: now + Math.max(0, lifetime - 60) * 1000,
		}
		return body.access_token
	}
}
