/**
 * One push notification as the outbox sends it (MOB-5). Title and body never
 * carry personal data beyond the Reference Number; `data` tells the app which
 * screen to open when the notification is tapped. FCM requires every `data`
 * value to be a string.
 */
export interface PushMessage {
	title: string
	body: string
	data: Record<string, string>
}

/**
 * What the push service said about one token. `invalid` means the token will
 * never work again (app uninstalled, token rotated, another project's token),
 * so the caller removes it. A failure worth retrying is thrown instead.
 */
export type PushResult = "sent" | "invalid"

/**
 * Sends one push notification to one device token (MOB-5). The worker depends
 * on this interface, not on Firebase, so another provider can be plugged in
 * without touching it.
 */
export interface PushSender {
	send(token: string, message: PushMessage): Promise<PushResult>

	/**
	 * Set only by a sender that reaches the user's open app instead of each
	 * device token (Socket.IO, see `SocketPushSender`). When present, the
	 * worker calls this once per notification and does not call `send`; the
	 * registered tokens then only say that push is on for at least one phone.
	 */
	sendToUser?(userId: string, message: PushMessage): Promise<UserPushResult>
}

/**
 * What a per-user sender did: `sent` when at least one of the user's apps was
 * connected and was handed the message, `offline` when none was. An offline
 * user is not sent the message later.
 */
export type UserPushResult = "sent" | "offline"

/**
 * Whether the environment selects push over Socket.IO
 * (`PUSH_PROVIDER=socket`). Read when the notifications module starts.
 */
export function isSocketPush(environment: NodeJS.ProcessEnv = process.env): boolean {
	return environment.PUSH_PROVIDER?.trim().toLowerCase() === "socket"
}

/** Nest injection token for the configured `PushSender`. */
export const PUSH_SENDER = Symbol("PUSH_SENDER")
