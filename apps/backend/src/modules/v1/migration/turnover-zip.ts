import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { open } from "node:fs/promises"
import { PassThrough, Readable, Transform, Writable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { createDeflateRaw, createInflateRaw } from "node:zlib"

/**
 * MIG-6 (RON-245): a ZIP written as a stream, so a turnover archive with every
 * stored file and the source bundle never sits in memory. Every entry uses a
 * data descriptor and ZIP64 sizes, so entries and the archive may pass 4 GiB.
 * Checked with Info-ZIP `unzip -t`, Windows `tar -xf` (bsdtar) and Python's
 * zipfile; any reader with ZIP64 and data-descriptor support opens it.
 */

const LOCAL_HEADER = 0x04034b50
const DATA_DESCRIPTOR = 0x08074b50
const CENTRAL_HEADER = 0x02014b50
const ZIP64_END = 0x06064b50
const ZIP64_LOCATOR = 0x07064b50
const END_OF_CENTRAL = 0x06054b50
const VERSION_ZIP64 = 45
/** Bit 3: sizes follow the data; bit 11: names are UTF-8. */
const FLAGS = 0x0808
const MAX32 = 0xffffffff
const MAX16 = 0xffff

const METHOD_STORE = 0
const METHOD_DEFLATE = 8

/** Already compressed: stored as they are, deflate would only cost time. */
const STORED_EXTENSIONS =
	/\.(gz|tgz|zip|bundle|pack|7z|xz|bz2|zst|jpe?g|png|gif|webp|avif|heic|mp4|mov|webm|mp3|pdf|docx|xlsx|pptx)$/i

let crcTable: Uint32Array | undefined

function table(): Uint32Array {
	if (crcTable) return crcTable
	crcTable = new Uint32Array(256)
	for (let n = 0; n < 256; n++) {
		let c = n
		for (let bit = 0; bit < 8; bit++) c = (c & 1) !== 0 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
		crcTable[n] = c >>> 0
	}
	return crcTable
}

/** CRC-32 (IEEE) carried across chunks: start with 0, pass the last result back in. */
export function crc32Update(crc: number, chunk: Uint8Array): number {
	const t = table()
	let c = (crc ^ MAX32) >>> 0
	for (let i = 0; i < chunk.length; i++) c = t[(c ^ chunk[i]!) & 0xff]! ^ (c >>> 8)
	return (c ^ MAX32) >>> 0
}

/** ZIP times are local wall-clock time, as unzip tools show them. */
function dosDateTime(date: Date): { time: number; date: number } {
	const year = Math.max(1980, date.getFullYear())
	return {
		time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
		date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
	}
}

export interface ZipEntryResult {
	path: string
	sizeBytes: number
	sha256: string
}

interface CentralRecord {
	name: Buffer
	method: number
	crc: number
	compressed: number
	size: number
	offset: number
}

export type ZipSource = Uint8Array | string | Readable | AsyncIterable<Uint8Array>

function toReadable(source: ZipSource): Readable {
	if (typeof source === "string") return Readable.from([Buffer.from(source, "utf8")])
	if (source instanceof Uint8Array) return Readable.from([Buffer.from(source)])
	if (source instanceof Readable) return source
	return Readable.from(source)
}

/** A valid entry name: relative, forward slashes, no empty, "." or ".." segments. */
export function assertZipPath(path: string): void {
	const segments = path.split("/")
	if (
		path.length === 0 ||
		path.length > 1024 ||
		path.includes("\\") ||
		path.includes("\0") ||
		segments.some(segment => segment === "" || segment === "." || segment === "..")
	) {
		throw new Error(`Invalid archive path "${path}"`)
	}
}

/**
 * Writes entries one after another to `out`, honouring back-pressure. Each
 * entry's size and sha256 are measured while it streams, for the manifest.
 */
export class ZipStreamWriter {
	private offset = 0
	private readonly records: CentralRecord[] = []
	private readonly names = new Set<string>()
	private finished = false
	private readonly stamp: { time: number; date: number }

	constructor(
		private readonly out: Writable,
		modified: Date = new Date()
	) {
		this.stamp = dosDateTime(modified)
	}

	/** Bytes written so far. */
	get bytesWritten(): number {
		return this.offset
	}

	private async emit(chunk: Buffer): Promise<void> {
		if (this.out.destroyed) throw new Error("The archive output was closed")
		this.offset += chunk.length
		if (!this.out.write(chunk)) await waitFor(this.out, "drain")
	}

	async add(path: string, source: ZipSource): Promise<ZipEntryResult> {
		if (this.finished) throw new Error("The archive is already finished")
		assertZipPath(path)
		if (this.names.has(path)) throw new Error(`Duplicate archive path "${path}"`)
		this.names.add(path)

		const name = Buffer.from(path, "utf8")
		const method = STORED_EXTENSIONS.test(path) ? METHOD_STORE : METHOD_DEFLATE
		const offset = this.offset

		const local = Buffer.alloc(30)
		local.writeUInt32LE(LOCAL_HEADER, 0)
		local.writeUInt16LE(VERSION_ZIP64, 4)
		local.writeUInt16LE(FLAGS, 6)
		local.writeUInt16LE(method, 8)
		local.writeUInt16LE(this.stamp.time, 10)
		local.writeUInt16LE(this.stamp.date, 12)
		local.writeUInt32LE(0, 14)
		local.writeUInt32LE(MAX32, 18)
		local.writeUInt32LE(MAX32, 22)
		local.writeUInt16LE(name.length, 26)
		local.writeUInt16LE(20, 28)
		// ZIP64 extra field; the real sizes are in the data descriptor.
		const extra = Buffer.alloc(20)
		extra.writeUInt16LE(0x0001, 0)
		extra.writeUInt16LE(16, 2)
		await this.emit(Buffer.concat([local, name, extra]))

		let crc = 0
		let size = 0
		const hash = createHash("sha256")
		const measure = new Transform({
			transform(chunk: Buffer, _encoding, callback) {
				crc = crc32Update(crc, chunk)
				size += chunk.length
				hash.update(chunk)
				callback(null, chunk)
			},
		})
		const dataStart = this.offset
		const sink = new Writable({
			write: (chunk: Buffer, _encoding, callback) => {
				this.emit(chunk).then(() => callback(), callback)
			},
		})
		await pipeline(
			toReadable(source),
			measure,
			method === METHOD_DEFLATE ? createDeflateRaw() : new PassThrough(),
			sink
		)
		const compressed = this.offset - dataStart

		const descriptor = Buffer.alloc(24)
		descriptor.writeUInt32LE(DATA_DESCRIPTOR, 0)
		descriptor.writeUInt32LE(crc, 4)
		descriptor.writeBigUInt64LE(BigInt(compressed), 8)
		descriptor.writeBigUInt64LE(BigInt(size), 16)
		await this.emit(descriptor)

		this.records.push({ name, method, crc, compressed, size, offset })
		return { path, sizeBytes: size, sha256: hash.digest("hex") }
	}

	/** Writes the central directory and ends `out`; resolves once `out` has flushed. */
	async finish(): Promise<void> {
		if (this.finished) throw new Error("The archive is already finished")
		this.finished = true
		const centralStart = this.offset
		for (const record of this.records) {
			const header = Buffer.alloc(46)
			header.writeUInt32LE(CENTRAL_HEADER, 0)
			header.writeUInt16LE(VERSION_ZIP64, 4)
			header.writeUInt16LE(VERSION_ZIP64, 6)
			header.writeUInt16LE(FLAGS, 8)
			header.writeUInt16LE(record.method, 10)
			header.writeUInt16LE(this.stamp.time, 12)
			header.writeUInt16LE(this.stamp.date, 14)
			header.writeUInt32LE(record.crc, 16)
			header.writeUInt32LE(MAX32, 20)
			header.writeUInt32LE(MAX32, 24)
			header.writeUInt16LE(record.name.length, 28)
			header.writeUInt16LE(28, 30)
			header.writeUInt16LE(0, 32)
			header.writeUInt16LE(0, 34)
			header.writeUInt16LE(0, 36)
			header.writeUInt32LE(0, 38)
			header.writeUInt32LE(MAX32, 42)
			const extra = Buffer.alloc(28)
			extra.writeUInt16LE(0x0001, 0)
			extra.writeUInt16LE(24, 2)
			extra.writeBigUInt64LE(BigInt(record.size), 4)
			extra.writeBigUInt64LE(BigInt(record.compressed), 12)
			extra.writeBigUInt64LE(BigInt(record.offset), 20)
			await this.emit(Buffer.concat([header, record.name, extra]))
		}
		const centralSize = this.offset - centralStart
		const zip64End = this.offset
		const count = BigInt(this.records.length)

		const end64 = Buffer.alloc(56)
		end64.writeUInt32LE(ZIP64_END, 0)
		end64.writeBigUInt64LE(44n, 4)
		end64.writeUInt16LE(VERSION_ZIP64, 12)
		end64.writeUInt16LE(VERSION_ZIP64, 14)
		end64.writeUInt32LE(0, 16)
		end64.writeUInt32LE(0, 20)
		end64.writeBigUInt64LE(count, 24)
		end64.writeBigUInt64LE(count, 32)
		end64.writeBigUInt64LE(BigInt(centralSize), 40)
		end64.writeBigUInt64LE(BigInt(centralStart), 48)

		const locator = Buffer.alloc(20)
		locator.writeUInt32LE(ZIP64_LOCATOR, 0)
		locator.writeUInt32LE(0, 4)
		locator.writeBigUInt64LE(BigInt(zip64End), 8)
		locator.writeUInt32LE(1, 16)

		const end = Buffer.alloc(22)
		end.writeUInt32LE(END_OF_CENTRAL, 0)
		end.writeUInt16LE(MAX16, 8)
		end.writeUInt16LE(MAX16, 10)
		end.writeUInt32LE(MAX32, 12)
		end.writeUInt32LE(MAX32, 16)
		await this.emit(Buffer.concat([end64, locator, end]))

		const done = waitFor(this.out, "finish")
		this.out.end()
		await done
	}
}

/** Resolves on `event`; rejects if the stream errors or closes first, so a broken output never hangs the job. */
function waitFor(stream: Writable, event: "drain" | "finish"): Promise<void> {
	return new Promise((resolve, reject) => {
		const cleanup = () => {
			stream.off(event, onEvent)
			stream.off("error", onError)
			stream.off("close", onClose)
		}
		const onEvent = () => {
			cleanup()
			resolve()
		}
		const onError = (error: Error) => {
			cleanup()
			reject(error)
		}
		const onClose = () => {
			cleanup()
			reject(new Error("The archive output was closed"))
		}
		stream.once(event, onEvent)
		stream.once("error", onError)
		stream.once("close", onClose)
	})
}

/** One entry of a ZIP on disk, from its central directory. */
export interface ZipDirectoryEntry {
	path: string
	method: number
	crc: number
	compressedSize: number
	size: number
	localOffset: number
}

function readZip64Extra(
	extra: Buffer,
	values: { size: number; compressedSize: number; localOffset: number }
): void {
	let at = 0
	while (at + 4 <= extra.length) {
		const id = extra.readUInt16LE(at)
		const length = extra.readUInt16LE(at + 2)
		if (id === 0x0001) {
			let field = at + 4
			const next = (): number => {
				const value = Number(extra.readBigUInt64LE(field))
				field += 8
				return value
			}
			if (values.size === MAX32) values.size = next()
			if (values.compressedSize === MAX32) values.compressedSize = next()
			if (values.localOffset === MAX32) values.localOffset = next()
			return
		}
		at += 4 + length
	}
}

/** The central directory of the ZIP at `file` (ZIP64 or not). Reads only the tail and the directory. */
export async function readZipDirectory(file: string): Promise<ZipDirectoryEntry[]> {
	const handle = await open(file, "r")
	try {
		const { size: fileSize } = await handle.stat()
		const tailSize = Math.min(fileSize, 22 + MAX16 + 20 + 56)
		const tail = Buffer.alloc(tailSize)
		await handle.read(tail, 0, tailSize, fileSize - tailSize)
		let endAt = -1
		for (let i = tailSize - 22; i >= 0; i--) {
			if (tail.readUInt32LE(i) === END_OF_CENTRAL) {
				endAt = i
				break
			}
		}
		if (endAt < 0) throw new Error("Not a ZIP archive (no end of central directory)")
		let count = tail.readUInt16LE(endAt + 10)
		let centralSize = tail.readUInt32LE(endAt + 12)
		let centralStart = tail.readUInt32LE(endAt + 16)
		const locatorAt = endAt - 20
		if (locatorAt >= 0 && tail.readUInt32LE(locatorAt) === ZIP64_LOCATOR) {
			const end64Offset = Number(tail.readBigUInt64LE(locatorAt + 8))
			const end64 = Buffer.alloc(56)
			await handle.read(end64, 0, 56, end64Offset)
			if (end64.readUInt32LE(0) !== ZIP64_END) throw new Error("Damaged ZIP64 end record")
			count = Number(end64.readBigUInt64LE(32))
			centralSize = Number(end64.readBigUInt64LE(40))
			centralStart = Number(end64.readBigUInt64LE(48))
		}
		const central = Buffer.alloc(centralSize)
		await handle.read(central, 0, centralSize, centralStart)
		const entries: ZipDirectoryEntry[] = []
		let at = 0
		for (let i = 0; i < count; i++) {
			if (central.readUInt32LE(at) !== CENTRAL_HEADER) throw new Error("Damaged central directory")
			const nameLength = central.readUInt16LE(at + 28)
			const extraLength = central.readUInt16LE(at + 30)
			const commentLength = central.readUInt16LE(at + 32)
			const values = {
				size: central.readUInt32LE(at + 24),
				compressedSize: central.readUInt32LE(at + 20),
				localOffset: central.readUInt32LE(at + 42),
			}
			readZip64Extra(
				central.subarray(at + 46 + nameLength, at + 46 + nameLength + extraLength),
				values
			)
			entries.push({
				path: central.toString("utf8", at + 46, at + 46 + nameLength),
				method: central.readUInt16LE(at + 10),
				crc: central.readUInt32LE(at + 16),
				...values,
			})
			at += 46 + nameLength + extraLength + commentLength
		}
		return entries
	} finally {
		await handle.close()
	}
}

/** The uncompressed bytes of one entry, as a stream. Stored and deflated entries only. */
export async function openZipEntry(file: string, entry: ZipDirectoryEntry): Promise<Readable> {
	if (entry.method !== METHOD_STORE && entry.method !== METHOD_DEFLATE) {
		throw new Error(`${entry.path}: unsupported compression method ${entry.method}`)
	}
	const handle = await open(file, "r")
	let dataStart: number
	try {
		const local = Buffer.alloc(30)
		await handle.read(local, 0, 30, entry.localOffset)
		if (local.readUInt32LE(0) !== LOCAL_HEADER) throw new Error(`${entry.path}: damaged entry`)
		dataStart = entry.localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28)
	} finally {
		await handle.close()
	}
	if (entry.compressedSize === 0) return Readable.from([])
	const raw = createReadStream(file, {
		start: dataStart,
		end: dataStart + entry.compressedSize - 1,
	})
	if (entry.method === METHOD_STORE) return raw
	const inflate = createInflateRaw()
	raw.on("error", error => inflate.destroy(error))
	return raw.pipe(inflate)
}

/** Reads one entry fully and checks its CRC; resolves with its size and sha256 (and the bytes when `keep`). */
export async function hashZipEntry(
	file: string,
	entry: ZipDirectoryEntry,
	keep = false
): Promise<{ sizeBytes: number; sha256: string; data?: Buffer }> {
	const hash = createHash("sha256")
	const kept: Buffer[] = []
	let crc = 0
	let size = 0
	for await (const chunk of await openZipEntry(file, entry)) {
		const buffer = chunk as Buffer
		hash.update(buffer)
		crc = crc32Update(crc, buffer)
		size += buffer.length
		if (keep) kept.push(buffer)
	}
	if (crc !== entry.crc || size !== entry.size) {
		throw new Error(`${entry.path}: CRC or size does not match the ZIP directory`)
	}
	return {
		sizeBytes: size,
		sha256: hash.digest("hex"),
		...(keep ? { data: Buffer.concat(kept) } : {}),
	}
}
