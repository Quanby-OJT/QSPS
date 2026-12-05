import { Logger } from "@nestjs/common"
import {
	WebSocketGateway,
	WebSocketServer,
	type OnGatewayConnection,
	type OnGatewayDisconnect,
	type OnGatewayInit,
} from "@nestjs/websockets"
import { fromNodeHeaders } from "better-auth/node"
import type { Namespace, Socket } from "socket.io"

import { getAuth, parseOriginList } from "@repo/auth"

import { env } from "@/config/env.config"

/** Socket.IO namespace the apps connect to. */
export const REALTIME_NAMESPACE = "/realtime"

/**
 * Socket.IO transport path. Under `/api/` so the same reverse proxy rule
 * that serves the API serves it too.
 */
export const REALTIME_PATH = "/api/socket.io"

/** Event that carries one notification to the app. */
export const NOTIFICATION_EVENT = "notification"

/** Error message a refused handshake carries; the app stops retrying on it. */
export const UNAUTHORIZED_MESSAGE = "unauthorized"

/** setTimeout cannot wait longer than this (about 24.8 days). */
const MAX_TIMER_MS = 2 ** 31 - 1

/** The room every socket of one user joins. */
export function userRoom(userId: string): string {
	return `user:${userId}`
}

/** What a verified handshake stores on the socket. */
export interface RealtimeSocketData {
	userId?: string
	expiresAt?: number
	expiryTimer?: ReturnType<typeof setTimeout>
}

type RealtimeSocket = Socket<
	Record<string, never>,
	Record<string, (...args: unknown[]) => void>,
	Record<string, never>,
	RealtimeSocketData
>

interface SessionLookup {
	user?: { id?: string }
	session?: { expiresAt?: Date | string }
}

/**
 * Looks up the Better Auth session the handshake carries: the session cookie
 * the app already sends to the API (or an `Authorization` header, if a client
 * uses one). Null when there is none or it is no longer valid.
 */
export async function sessionForHandshake(
	headers: Record<string, string | string[] | undefined>
): Promise<{ userId: string; expiresAt?: number } | null> {
	const found = (await getAuth().api.getSession({
		headers: fromNodeHeaders(headers),
	})) as SessionLookup | null
	const userId = found?.user?.id
	if (typeof userId !== "string" || userId.length === 0) return null
	const raw = found?.session?.expiresAt
	const expiresAt = raw === undefined ? undefined : new Date(raw).getTime()
	return { userId, expiresAt: Number.isFinite(expiresAt) ? expiresAt : undefined }
}

/**
 * Realtime channel to signed-in apps over Socket.IO.
 *
 * - The handshake must carry a valid session; otherwise the connection is
 *   refused with `unauthorized` and never reaches a handler.
 * - Each socket joins its user's room, so a message for a user reaches every
 *   app that user has open, and nobody else.
 * - A socket is disconnected when its session expires; the app reconnects and
 *   the handshake is checked again.
 *
 * The gateway handles no client messages: it only sends. Rooms live in this
 * process (the default in-memory adapter), which suits one backend instance.
 * Several instances would need a shared adapter (for example Redis) and
 * sticky sessions for the polling transport.
 */
@WebSocketGateway({
	namespace: REALTIME_NAMESPACE,
	path: REALTIME_PATH,
	serveClient: false,
	// Browsers only; the phone app sends no Origin. Same list as the HTTP API.
	cors: { origin: parseOriginList(env.CORS_ORIGINS), credentials: true },
})
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
	private readonly logger = new Logger(RealtimeGateway.name)

	@WebSocketServer()
	server!: Namespace

	/** The session lookup; replaced in unit tests. */
	lookup: typeof sessionForHandshake = sessionForHandshake

	afterInit(namespace: Namespace): void {
		namespace.use((socket, next) => {
			this.authenticate(socket as RealtimeSocket).then(
				() => next(),
				(error: unknown) => next(error instanceof Error ? error : new Error(UNAUTHORIZED_MESSAGE))
			)
		})
	}

	/** Refuses a handshake without a valid session; remembers the user otherwise. */
	async authenticate(socket: RealtimeSocket): Promise<void> {
		let session: Awaited<ReturnType<typeof sessionForHandshake>>
		try {
			session = await this.lookup(socket.handshake.headers)
		} catch {
			session = null
		}
		if (!session) throw new Error(UNAUTHORIZED_MESSAGE)
		socket.data.userId = session.userId
		socket.data.expiresAt = session.expiresAt
	}

	async handleConnection(socket: RealtimeSocket): Promise<void> {
		const userId = socket.data.userId
		if (!userId) {
			socket.disconnect(true)
			return
		}
		await socket.join(userRoom(userId))
		const expiresAt = socket.data.expiresAt
		if (expiresAt !== undefined) {
			const wait = Math.max(0, Math.min(expiresAt - Date.now(), MAX_TIMER_MS))
			socket.data.expiryTimer = setTimeout(() => socket.disconnect(true), wait)
		}
	}

	handleDisconnect(socket: RealtimeSocket): void {
		if (socket.data.expiryTimer) clearTimeout(socket.data.expiryTimer)
		socket.data.expiryTimer = undefined
	}

	/**
	 * Sends [payload] as [event] to every app [userId] has connected. Answers
	 * whether at least one was connected; nothing is kept for later.
	 */
	async emitToUser(userId: string, event: string, payload: unknown): Promise<boolean> {
		const room = userRoom(userId)
		const sockets = await this.server.in(room).fetchSockets()
		if (sockets.length === 0) return false
		this.server.to(room).emit(event, payload)
		this.logger.debug(`Realtime ${event} sent to ${sockets.length} socket(s)`)
		return true
	}
}
