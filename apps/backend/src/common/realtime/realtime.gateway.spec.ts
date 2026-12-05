import { getAuth } from "@repo/auth"

import {
	RealtimeGateway,
	sessionForHandshake,
	UNAUTHORIZED_MESSAGE,
	userRoom,
	type RealtimeSocketData,
} from "./realtime.gateway"

jest.mock("@/config/env.config", () => ({ env: { CORS_ORIGINS: "http://localhost:3001" } }))
jest.mock("better-auth/node", () => ({
	fromNodeHeaders: (headers: Record<string, string>) => new Headers(headers),
}))
jest.mock("@repo/auth", () => ({
	getAuth: jest.fn(),
	parseOriginList: (value: string) => value.split(","),
}))

type Middleware = (socket: unknown, next: (error?: Error) => void) => void

function fakeSocket(headers: Record<string, string> = {}) {
	return {
		handshake: { headers },
		data: {} as RealtimeSocketData,
		join: jest.fn().mockResolvedValue(undefined),
		disconnect: jest.fn(),
	}
}

describe("RealtimeGateway", () => {
	let gateway: RealtimeGateway
	const lookup = jest.fn()

	beforeEach(() => {
		jest.useRealTimers()
		lookup.mockReset()
		gateway = new RealtimeGateway()
		gateway.lookup = lookup
	})

	describe("handshake", () => {
		function middleware(): Middleware {
			const use = jest.fn()
			gateway.afterInit({ use } as never)
			return use.mock.calls[0][0] as Middleware
		}

		it("accepts a socket whose session cookie is valid and remembers its user", async () => {
			lookup.mockResolvedValue({ userId: "client-1", expiresAt: Date.now() + 60_000 })
			const socket = fakeSocket({ cookie: "better-auth.session_token=abc" })
			const next = jest.fn()
			middleware()(socket, next)
			await new Promise(setImmediate)
			expect(lookup).toHaveBeenCalledWith({ cookie: "better-auth.session_token=abc" })
			expect(next).toHaveBeenCalledWith()
			expect(socket.data.userId).toBe("client-1")
		})

		it("refuses a socket without a session", async () => {
			lookup.mockResolvedValue(null)
			const socket = fakeSocket()
			const next = jest.fn()
			middleware()(socket, next)
			await new Promise(setImmediate)
			expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: UNAUTHORIZED_MESSAGE }))
			expect(socket.data.userId).toBeUndefined()
		})

		it("refuses a socket when the session lookup fails", async () => {
			lookup.mockRejectedValue(new Error("database unavailable"))
			const next = jest.fn()
			middleware()(fakeSocket({ cookie: "x" }), next)
			await new Promise(setImmediate)
			expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: UNAUTHORIZED_MESSAGE }))
		})
	})

	describe("connection", () => {
		it("joins the user's own room", async () => {
			const socket = fakeSocket()
			socket.data.userId = "client-1"
			await gateway.handleConnection(socket as never)
			expect(socket.join).toHaveBeenCalledWith("user:client-1")
			expect(socket.disconnect).not.toHaveBeenCalled()
		})

		it("disconnects a socket that has no verified user", async () => {
			const socket = fakeSocket()
			await gateway.handleConnection(socket as never)
			expect(socket.join).not.toHaveBeenCalled()
			expect(socket.disconnect).toHaveBeenCalledWith(true)
		})

		it("disconnects when the session expires, and not after a disconnect", async () => {
			jest.useFakeTimers()
			const expiring = fakeSocket()
			expiring.data = { userId: "client-1", expiresAt: Date.now() + 1_000 }
			await gateway.handleConnection(expiring as never)
			jest.advanceTimersByTime(1_000)
			expect(expiring.disconnect).toHaveBeenCalledWith(true)

			const leaving = fakeSocket()
			leaving.data = { userId: "client-2", expiresAt: Date.now() + 1_000 }
			await gateway.handleConnection(leaving as never)
			gateway.handleDisconnect(leaving as never)
			jest.advanceTimersByTime(1_000)
			expect(leaving.disconnect).not.toHaveBeenCalled()
		})
	})

	describe("emitToUser", () => {
		function server(connected: number) {
			const emit = jest.fn()
			const fetchSockets = jest.fn().mockResolvedValue(new Array(connected).fill({}))
			const namespace = {
				in: jest.fn(() => ({ fetchSockets })),
				to: jest.fn(() => ({ emit })),
			}
			gateway.server = namespace as never
			return { namespace, emit }
		}

		it("emits to the user's room only", async () => {
			const { namespace, emit } = server(2)
			await expect(gateway.emitToUser("client-1", "notification", { title: "t" })).resolves.toBe(
				true
			)
			expect(namespace.in).toHaveBeenCalledWith("user:client-1")
			expect(namespace.to).toHaveBeenCalledWith("user:client-1")
			expect(emit).toHaveBeenCalledWith("notification", { title: "t" })
		})

		it("answers false and emits nothing when the user has no connected app", async () => {
			const { emit } = server(0)
			await expect(gateway.emitToUser("client-1", "notification", {})).resolves.toBe(false)
			expect(emit).not.toHaveBeenCalled()
		})
	})

	it("names one room per user", () => {
		expect(userRoom("a")).toBe("user:a")
		expect(userRoom("a")).not.toBe(userRoom("b"))
	})
})

describe("sessionForHandshake", () => {
	const getSession = jest.fn()

	beforeEach(() => {
		getSession.mockReset()
		;(getAuth as jest.Mock).mockReturnValue({ api: { getSession } })
	})

	it("reads the session from the handshake cookie", async () => {
		getSession.mockResolvedValue({
			user: { id: "client-1" },
			session: { expiresAt: "2026-12-31T00:00:00.000Z" },
		})
		await expect(sessionForHandshake({ cookie: "better-auth.session_token=abc" })).resolves.toEqual(
			{
				userId: "client-1",
				expiresAt: Date.parse("2026-12-31T00:00:00.000Z"),
			}
		)
		const headers = getSession.mock.calls[0][0].headers as Headers
		expect(headers.get("cookie")).toBe("better-auth.session_token=abc")
	})

	it("answers null without a session", async () => {
		getSession.mockResolvedValue(null)
		await expect(sessionForHandshake({})).resolves.toBeNull()
	})
})
