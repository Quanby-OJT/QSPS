import { Injectable, Logger } from "@nestjs/common"

import { FcmPushSender } from "./fcm.push-sender"
import type { PushMessage, PushResult, PushSender } from "./push-sender"

/**
 * The push sender the environment configures (MOB-5), like the SMS gateway:
 *
 * - `PUSH_PROVIDER=fcm` with `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and
 *   `FCM_PRIVATE_KEY` (a Firebase service account) sends through Firebase.
 * - `PUSH_PROVIDER=socket` never reaches this function: the notifications
 *   module provides `SocketPushSender` instead (see `isSocketPush`).
 * - Unset outside production: the development sender logs that a push was
 *   serialized, without the token or the text, and sends nothing.
 * - Unset in production: every send fails, so the outbox retries and then
 *   marks the row `failed`, the same as an unconfigured SMS gateway.
 */
export function createPushSender(environment: NodeJS.ProcessEnv = process.env): PushSender {
	const provider = environment.PUSH_PROVIDER?.trim()
	if (!provider) {
		if (environment.NODE_ENV === "production") throw new Error("Push provider is not configured")
		return new DevPushSender()
	}
	if (provider !== "fcm") throw new Error("Push provider is not supported")

	const projectId = environment.FCM_PROJECT_ID?.trim()
	const clientEmail = environment.FCM_CLIENT_EMAIL?.trim()
	// .env files keep a PEM key on one line, with "\n" for each line break.
	const privateKey = environment.FCM_PRIVATE_KEY?.replace(/\\n/g, "\n").trim()
	if (!projectId || !clientEmail || !privateKey?.includes("PRIVATE KEY")) {
		throw new Error("Push provider credentials are missing")
	}
	return new FcmPushSender({ projectId, clientEmail, privateKey })
}

/** Development only: nothing leaves the machine. */
export class DevPushSender implements PushSender {
	private readonly logger = new Logger("PushDev")

	async send(_token: string, message: PushMessage): Promise<PushResult> {
		this.logger.log(
			`[push-dev] serialized (not sent) template=${message.data.template ?? "unknown"}`
		)
		return "sent"
	}
}

/**
 * Resolves the configured sender on the first send, so a missing setting
 * fails that send (and is retried) instead of stopping the server at boot.
 */
@Injectable()
export class ConfiguredPushSender implements PushSender {
	private sender: PushSender | undefined

	async send(token: string, message: PushMessage): Promise<PushResult> {
		this.sender ??= createPushSender()
		return this.sender.send(token, message)
	}
}
