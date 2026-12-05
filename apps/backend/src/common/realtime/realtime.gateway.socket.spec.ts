import type { INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "net"
import { io, type Socket } from "socket.io-client"

import {
	NOTIFICATION_EVENT,
	REALTIME_NAMESPACE,
	REALTIME_PATH,
	RealtimeGateway,
	UNAUTHORIZED_MESSAGE,
} from "./realtime.gateway"
import { RealtimeModule } from "./realtime.module"

jest.mock("@/config/env.config", () => ({ env: { CORS_ORIGINS: "http://localhost:3001" } }))
jest.mock("better-auth/node", () => ({
	fromNodeHeaders: (headers: Record<string, string>) => new Headers(headers),
}))
jest.mock("@repo/auth", () => ({
	getAuth: jest.fn(),
	parseOriginList: (value: string) => value.split(","),
}))

/**
 * The gateway over a real Socket.IO server and client: the path and namespace
 * the app uses, the handshake check, and delivery to the right user only.
 */
describe("RealtimeGateway over Socket.IO", () => {
	let app: INestApplication
	let gateway: RealtimeGateway
	let url: string
	const clients: Socket[] = []

	beforeAll(async () => {
		const moduleRef = await Test.createTestingModule({ imports: [RealtimeModule] }).compile()
		app = moduleRef.createNestApplication({ logger: false })
		await app.listen(0, "127.0.0.1")
		const { port } = app.getHttpServer().address() as AddressInfo
		url = `http://127.0.0.1:${port}${REALTIME_NAMESPACE}`
		gateway = app.get(RealtimeGateway)
		// A cookie names the user; anything else has no session.
		gateway.lookup = async headers => {
			const match = /session=(\w+)/.exec(String(headers.cookie ?? ""))
			return match?.[1] ? { userId: match[1] } : null
		}
	})

	afterEach(() => {
		for (const client of clients.splice(0)) client.disconnect()
	})

	afterAll(async () => {
		await app.close()
	})

	function connect(cookie?: string): Socket {
		const client = io(url, {
			path: REALTIME_PATH,
			transports: ["websocket"],
			reconnection: false,
			forceNew: true,
			extraHeaders: cookie ? { cookie } : {},
		})
		clients.push(client)
		return client
	}

	function connected(client: Socket): Promise<void> {
		return new Promise((resolve, reject) => {
			client.once("connect", () => resolve())
			client.once("connect_error", reject)
		})
	}

	it("refuses a handshake without a session", async () => {
		const client = connect()
		await expect(connected(client)).rejects.toThrow(UNAUTHORIZED_MESSAGE)
	})

	it("delivers a notification to the signed-in user's sockets and nobody else", async () => {
		const mine = connect("session=alice")
		const other = connect("session=bob")
		await Promise.all([connected(mine), connected(other)])

		const received = new Promise(resolve => mine.once(NOTIFICATION_EVENT, resolve))
		const leaked = jest.fn()
		other.on(NOTIFICATION_EVENT, leaked)

		await expect(
			gateway.emitToUser("alice", NOTIFICATION_EVENT, { title: "Payment received" })
		).resolves.toBe(true)
		await expect(received).resolves.toEqual({ title: "Payment received" })
		await new Promise(resolve => setTimeout(resolve, 50))
		expect(leaked).not.toHaveBeenCalled()
	})

	it("answers false for a user with no connected app", async () => {
		await expect(gateway.emitToUser("carol", NOTIFICATION_EVENT, {})).resolves.toBe(false)
	})
})
