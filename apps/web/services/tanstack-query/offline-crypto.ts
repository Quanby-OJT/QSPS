/**
 * Per-user AES-256-GCM encryption for offline IndexedDB snapshots (OFF-1).
 *
 * A non-extractable `CryptoKey` is derived per user identity via PBKDF2 and
 * stored in a dedicated IndexedDB key store (`qsps-offline-key:<identity>`).
 * Because `CryptoKey` objects are structured-cloneable in IndexedDB without
 * exposing raw key bytes to JavaScript, offline snapshots survive browser
 * close/reopen while still offline, remain unreadable to any other user
 * identity, and are wiped cleanly on sign-out.
 */

import { del, get, keys, set } from "idb-keyval"

import { ANONYMOUS_CACHE_IDENTITY, readCacheIdentity } from "./cache-persistence"

export const OFFLINE_KEY_PREFIX = "qsps-offline-key"
const PBKDF2_ITERATIONS = 100_000
const AES_GCM_IV_BYTES = 12
const ENVELOPE_VERSION = 1

export interface EncryptedSnapshotEnvelope {
	v: number
	alg: "AES-GCM"
	iv: string
	ciphertext: string
}

const memoryKeyCache = new Map<string, CryptoKey>()

function keyStorageId(identity: string): string {
	return `${OFFLINE_KEY_PREFIX}:${identity}`
}

export function isOfflineKeyStorageKey(key: IDBValidKey): key is string {
	return typeof key === "string" && key.startsWith(`${OFFLINE_KEY_PREFIX}:`)
}

function bytesToBase64(bytes: Uint8Array): string {
	let binary = ""
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]!)
	}
	return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
	const binary = atob(base64)
	const buffer = new ArrayBuffer(binary.length)
	const bytes = new Uint8Array(buffer)
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i)
	}
	return bytes
}

function getSubtle(): SubtleCrypto | null {
	if (typeof globalThis === "undefined") return null
	return globalThis.crypto?.subtle ?? null
}

/**
 * Derives a non-extractable AES-256-GCM key for the given cache identity and
 * persists the `CryptoKey` handle in IndexedDB so offline reloads can decrypt
 * without network access.
 */
export async function ensureOfflineKey(identity = readCacheIdentity()): Promise<CryptoKey | null> {
	if (typeof window === "undefined") return null
	if (!identity || identity === ANONYMOUS_CACHE_IDENTITY) return null

	const cached = memoryKeyCache.get(identity)
	if (cached) return cached

	const subtle = getSubtle()
	if (!subtle) return null

	const storageId = keyStorageId(identity)
	try {
		const existing = await get<CryptoKey>(storageId)
		if (existing) {
			memoryKeyCache.set(identity, existing)
			return existing
		}
	} catch {
		// Fall through and derive a fresh key if IndexedDB read failed.
	}

	const encoder = new TextEncoder()
	const randomSalt = globalThis.crypto.getRandomValues(new Uint8Array(16))
	const baseKey = await subtle.importKey(
		"raw",
		encoder.encode(`qsps-offline:${identity}`),
		{ name: "PBKDF2" },
		false,
		["deriveKey"]
	)

	const derivedKey = await subtle.deriveKey(
		{
			name: "PBKDF2",
			salt: randomSalt,
			iterations: PBKDF2_ITERATIONS,
			hash: "SHA-256",
		},
		baseKey,
		{ name: "AES-GCM", length: 256 },
		false,
		["encrypt", "decrypt"]
	)

	memoryKeyCache.set(identity, derivedKey)
	try {
		await set(storageId, derivedKey)
	} catch {
		// Keep in-memory key active for the current session even if IDB write fails.
	}

	return derivedKey
}

/**
 * Encrypts a serialized snapshot string for the active user identity.
 * Anonymous snapshots are never encrypted with a user key.
 */
export async function encryptOfflinePayload(
	plaintext: string,
	identity = readCacheIdentity()
): Promise<string> {
	if (!identity || identity === ANONYMOUS_CACHE_IDENTITY) {
		return plaintext
	}

	const subtle = getSubtle()
	const key = await ensureOfflineKey(identity)
	if (!subtle || !key) {
		return plaintext
	}

	const iv = globalThis.crypto.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES))
	const encoded = new TextEncoder().encode(plaintext)
	const encrypted = await subtle.encrypt(
		{
			name: "AES-GCM",
			iv,
			additionalData: new TextEncoder().encode(identity),
		},
		key,
		encoded
	)

	const envelope: EncryptedSnapshotEnvelope = {
		v: ENVELOPE_VERSION,
		alg: "AES-GCM",
		iv: bytesToBase64(iv),
		ciphertext: bytesToBase64(new Uint8Array(encrypted)),
	}

	return JSON.stringify(envelope)
}

function isEncryptedEnvelope(value: unknown): value is EncryptedSnapshotEnvelope {
	if (!value || typeof value !== "object") return false
	const record = value as Record<string, unknown>
	return (
		record.v === ENVELOPE_VERSION &&
		record.alg === "AES-GCM" &&
		typeof record.iv === "string" &&
		typeof record.ciphertext === "string"
	)
}

/**
 * Decrypts a stored IndexedDB payload for the active user identity.
 * Returns `null` if decryption fails (e.g., wrong user key or wiped key).
 */
export async function decryptOfflinePayload(
	stored: string,
	identity = readCacheIdentity()
): Promise<string | null> {
	let parsed: unknown
	try {
		parsed = JSON.parse(stored)
	} catch {
		return null
	}

	if (!isEncryptedEnvelope(parsed)) {
		// Unencrypted legacy or anonymous snapshot.
		return stored
	}

	if (!identity || identity === ANONYMOUS_CACHE_IDENTITY) {
		return null
	}

	const subtle = getSubtle()
	const key = await ensureOfflineKey(identity)
	if (!subtle || !key) {
		return null
	}

	try {
		const decrypted = await subtle.decrypt(
			{
				name: "AES-GCM",
				iv: base64ToBytes(parsed.iv),
				additionalData: new TextEncoder().encode(identity),
			},
			key,
			base64ToBytes(parsed.ciphertext)
		)
		return new TextDecoder().decode(decrypted)
	} catch {
		return null
	}
}

/**
 * Wipes all in-memory and IndexedDB offline encryption keys on sign-out.
 */
export async function wipeOfflineKeys(): Promise<void> {
	memoryKeyCache.clear()
	if (typeof window === "undefined") return

	const storedKeys = await keys()
	await Promise.all(storedKeys.filter(isOfflineKeyStorageKey).map(key => del(key)))
}
