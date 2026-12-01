import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const idbState = new Map<string, unknown>()

vi.mock("idb-keyval", () => ({
	get: vi.fn(async (key: string) => idbState.get(key)),
	set: vi.fn(async (key: string, value: unknown) => {
		idbState.set(key, value)
	}),
	del: vi.fn(async (key: string) => {
		idbState.delete(key)
	}),
	keys: vi.fn(async () => [...idbState.keys()]),
}))

const { writeCacheIdentity } = await import("./cache-persistence")
const {
	decryptOfflinePayload,
	encryptOfflinePayload,
	OFFLINE_KEY_PREFIX,
	wipeOfflineKeys,
} = await import("./offline-crypto")

beforeEach(() => {
	idbState.clear()
	window.localStorage.clear()
})

afterEach(async () => {
	await wipeOfflineKeys()
	vi.clearAllMocks()
})

describe("offline-crypto", () => {
	it("encrypts and decrypts payloads for the signed-in user", async () => {
		writeCacheIdentity("staff-user-1")
		const plaintext = JSON.stringify({ mutations: [{ clientOpId: "op-123" }] })

		const cipher = await encryptOfflinePayload(plaintext)
		expect(cipher).not.toContain("op-123")
		expect(JSON.parse(cipher)).toMatchObject({ v: 1, alg: "AES-GCM" })

		const decrypted = await decryptOfflinePayload(cipher)
		expect(decrypted).toBe(plaintext)
	})

	it("refuses decryption when a different user is signed in", async () => {
		writeCacheIdentity("staff-user-1")
		const cipher = await encryptOfflinePayload(JSON.stringify({ secret: "patient-data" }))

		writeCacheIdentity("staff-user-2")
		expect(await decryptOfflinePayload(cipher)).toBeNull()
	})

	it("wipes all stored CryptoKeys on sign-out so old snapshots cannot be decrypted", async () => {
		writeCacheIdentity("staff-user-1")
		const cipher = await encryptOfflinePayload(JSON.stringify({ secret: "walk-in" }))
		expect([...idbState.keys()].some(k => k.startsWith(`${OFFLINE_KEY_PREFIX}:`))).toBe(true)

		await wipeOfflineKeys()
		expect([...idbState.keys()].some(k => k.startsWith(`${OFFLINE_KEY_PREFIX}:`))).toBe(false)
	})
})