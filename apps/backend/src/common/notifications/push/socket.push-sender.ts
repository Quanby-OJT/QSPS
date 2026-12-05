import { Injectable } from "@nestjs/common"

import { NOTIFICATION_EVENT, RealtimeGateway } from "@/common/realtime/realtime.gateway"

import type { PushMessage, PushResult, PushSender, UserPushResult } from "./push-sender"

/**
 * What the app receives as the `notification` event: the same title, body and
 * deep-link data a push carries, plus the event name on its own.
 */
export interface RealtimeNotification {
	title: string
	body: string
	template: string
	data: Record<string, string>
}

/**
 * Push over Socket.IO (`PUSH_PROVIDER=socket`). The message is emitted to the
 * user's room on the realtime gateway, so every app the user has open and
 * connected gets it. A user with no connected app is `offline`: the worker
 * marks the row `failed`, as it does when no phone is registered, and nothing
 * is sent later. A closed app gets nothing; that needs FCM or APNs.
 */
@Injectable()
export class SocketPushSender implements PushSender {
	constructor(private readonly realtime: RealtimeGateway) {}

	/** Not used: this sender is addressed by user, never by device token. */
	async send(): Promise<PushResult> {
		throw new Error("Socket.IO push is sent per user")
	}

	async sendToUser(userId: string, message: PushMessage): Promise<UserPushResult> {
		const notification: RealtimeNotification = {
			title: message.title,
			body: message.body,
			template: message.data.template ?? "unknown",
			data: message.data,
		}
		const delivered = await this.realtime.emitToUser(userId, NOTIFICATION_EVENT, notification)
		return delivered ? "sent" : "offline"
	}
}
