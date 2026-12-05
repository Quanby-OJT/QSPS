import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { Transform, type TransformCallback } from "node:stream"

/**
 * MIG-6 (RON-245): the streaming turnover file format, "QSPSTRN2".
 *
 * Format 1 (QSPSTRN1, turnover-rules.ts) encrypts the whole ZIP in one
 * AES-256-GCM message, so it must fit in memory. Format 2 cuts the ZIP into
 * chunks and seals each chunk on its own (the STREAM construction), so an
 * archive holding every stored file and the source bundle is encrypted and
 * decrypted with constant memory:
 *
 *   header  "QSPSTRN2" | chunk size (u32 BE) | nonce prefix (8 random bytes)
 *   record  final flag (1 byte: 0 more, 1 last) | ciphertext length (u32 BE)
 *           | ciphertext | GCM tag (16 bytes)
 *
 * Record i uses IV = nonce prefix | i (u32 BE) and authenticates the header,
 * its flag and i as additional data. So a changed header, a reordered,
 * dropped or altered chunk, a cut-off file (no final record) and bytes after
 * the final record are all refused.
 */

export const STREAM_MAGIC = Buffer.from("QSPSTRN2", "ascii")
export const STREAM_HEADER_BYTES = STREAM_MAGIC.length + 4 + 8
export const DEFAULT_CHUNK_BYTES = 1024 * 1024
/** A header asking for bigger chunks is refused, so a bad file cannot make us buffer much. */
const MAX_CHUNK_BYTES = 16 * 1024 * 1024
const TAG_BYTES = 16
const RECORD_HEAD_BYTES = 5
const MAX_RECORDS = 0xffffffff

function iv(prefix: Buffer, index: number): Buffer {
	const value = Buffer.alloc(12)
	prefix.copy(value, 0)
	value.writeUInt32BE(index, 8)
	return value
}

function aad(header: Buffer, final: boolean, index: number): Buffer {
	const tail = Buffer.alloc(5)
	tail.writeUInt8(final ? 1 : 0, 0)
	tail.writeUInt32BE(index, 1)
	return Buffer.concat([header, tail])
}

/** Encrypts a byte stream into format 2 with BOQ's 32-byte key. */
export class TurnoverEncryptStream extends Transform {
	private readonly header: Buffer
	private readonly prefix: Buffer
	private pending: Buffer[] = []
	private pendingBytes = 0
	private index = 0

	constructor(
		private readonly key: Buffer,
		private readonly chunkBytes: number = DEFAULT_CHUNK_BYTES
	) {
		super()
		if (key.length !== 32) throw new Error("The turnover key must be 32 bytes")
		if (!Number.isInteger(chunkBytes) || chunkBytes < 1 || chunkBytes > MAX_CHUNK_BYTES) {
			throw new Error("Invalid chunk size")
		}
		this.prefix = randomBytes(8)
		this.header = Buffer.alloc(STREAM_HEADER_BYTES)
		STREAM_MAGIC.copy(this.header, 0)
		this.header.writeUInt32BE(chunkBytes, STREAM_MAGIC.length)
		this.prefix.copy(this.header, STREAM_MAGIC.length + 4)
		this.push(this.header)
	}

	private seal(plain: Buffer, final: boolean): void {
		if (this.index >= MAX_RECORDS) throw new Error("The archive is too large for one turnover file")
		const cipher = createCipheriv("aes-256-gcm", this.key, iv(this.prefix, this.index))
		cipher.setAAD(aad(this.header, final, this.index))
		const body = Buffer.concat([cipher.update(plain), cipher.final()])
		const head = Buffer.alloc(RECORD_HEAD_BYTES)
		head.writeUInt8(final ? 1 : 0, 0)
		head.writeUInt32BE(body.length, 1)
		this.push(Buffer.concat([head, body, cipher.getAuthTag()]))
		this.index += 1
	}

	override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
		try {
			this.pending.push(chunk)
			this.pendingBytes += chunk.length
			if (this.pendingBytes > this.chunkBytes) {
				let all = Buffer.concat(this.pending)
				// Keep at least one byte back, so the final record is never sealed early.
				while (all.length > this.chunkBytes) {
					this.seal(all.subarray(0, this.chunkBytes), false)
					all = all.subarray(this.chunkBytes)
				}
				this.pending = [all]
				this.pendingBytes = all.length
			}
			callback()
		} catch (error) {
			callback(error as Error)
		}
	}

	override _flush(callback: TransformCallback): void {
		try {
			this.seal(Buffer.concat(this.pending), true)
			this.pending = []
			callback()
		} catch (error) {
			callback(error as Error)
		}
	}
}

/**
 * Decrypts format 2. Each chunk is checked before its bytes are passed on; a
 * file that is cut off or has anything after the last chunk fails at the end,
 * so write to a temporary file and keep it only when the stream finishes.
 */
export class TurnoverDecryptStream extends Transform {
	private buffer: Buffer = Buffer.alloc(0)
	private header: Buffer | null = null
	private chunkBytes = 0
	private index = 0
	private done = false

	constructor(private readonly key: Buffer) {
		super()
		if (key.length !== 32) throw new Error("The turnover key must be 32 bytes")
	}

	private open(): boolean {
		if (!this.header) {
			if (this.buffer.length < STREAM_HEADER_BYTES) return false
			const header = this.buffer.subarray(0, STREAM_HEADER_BYTES)
			if (!header.subarray(0, STREAM_MAGIC.length).equals(STREAM_MAGIC)) {
				throw new Error("This is not a QSPS turnover file (format 2)")
			}
			this.chunkBytes = header.readUInt32BE(STREAM_MAGIC.length)
			if (this.chunkBytes < 1 || this.chunkBytes > MAX_CHUNK_BYTES) {
				throw new Error("This turnover file has an invalid header")
			}
			this.header = Buffer.from(header)
			this.buffer = this.buffer.subarray(STREAM_HEADER_BYTES)
		}
		while (this.buffer.length >= RECORD_HEAD_BYTES) {
			if (this.done) throw new Error("This turnover file has data after its last chunk")
			const flag = this.buffer.readUInt8(0)
			const length = this.buffer.readUInt32BE(1)
			if (flag > 1 || length > this.chunkBytes) {
				throw new Error("This turnover file is damaged or was changed")
			}
			const total = RECORD_HEAD_BYTES + length + TAG_BYTES
			if (this.buffer.length < total) return true
			const final = flag === 1
			const decipher = createDecipheriv(
				"aes-256-gcm",
				this.key,
				iv(this.header.subarray(STREAM_MAGIC.length + 4), this.index)
			)
			decipher.setAAD(aad(this.header, final, this.index))
			decipher.setAuthTag(this.buffer.subarray(RECORD_HEAD_BYTES + length, total))
			let plain: Buffer
			try {
				plain = Buffer.concat([
					decipher.update(this.buffer.subarray(RECORD_HEAD_BYTES, RECORD_HEAD_BYTES + length)),
					decipher.final(),
				])
			} catch {
				throw new Error("Wrong key, or the turnover file is damaged or was changed")
			}
			this.push(plain)
			this.buffer = this.buffer.subarray(total)
			this.index += 1
			if (final) this.done = true
		}
		return true
	}

	override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
		try {
			this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
			this.open()
			callback()
		} catch (error) {
			callback(error as Error)
		}
	}

	override _flush(callback: TransformCallback): void {
		if (!this.done || this.buffer.length > 0) {
			callback(
				new Error(
					this.done
						? "This turnover file has data after its last chunk"
						: "This turnover file is incomplete (cut off before its last chunk)"
				)
			)
			return
		}
		callback()
	}
}

/** Which format a turnover file is, from its first 8 bytes. */
export function turnoverFormatOf(head: Uint8Array): 1 | 2 | null {
	const magic = Buffer.from(head.subarray(0, 8)).toString("ascii")
	if (magic === "QSPSTRN1") return 1
	if (magic === "QSPSTRN2") return 2
	return null
}
