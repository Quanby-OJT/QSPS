import { crc32 } from "node:zlib"

type Entry = {
	name: string
	chunks: Iterable<Buffer> | AsyncIterable<Buffer>
}

/** ZIP32 with stored entries and data descriptors, so the sheet can be written incrementally. */
export async function* streamZip(entries: Entry[]): AsyncGenerator<Buffer> {
	const central: Buffer[] = []
	let offset = 0
	const flags = 0x0808
	const max = 0xffffffff

	for (const entry of entries) {
		const name = Buffer.from(entry.name)
		const start = offset
		const local = Buffer.alloc(30)
		local.writeUInt32LE(0x04034b50, 0)
		local.writeUInt16LE(20, 4)
		local.writeUInt16LE(flags, 6)
		local.writeUInt16LE(name.length, 26)
		yield local
		yield name
		let size = 0
		let checksum = 0
		for await (const chunk of entry.chunks) {
			size += chunk.length
			if (start + local.length + name.length + size + 16 >= max) {
				throw new Error("Spreadsheet exceeded the ZIP32 size limit")
			}
			checksum = crc32(chunk, checksum)
			yield chunk
		}
		const descriptor = Buffer.alloc(16)
		descriptor.writeUInt32LE(0x08074b50, 0)
		descriptor.writeUInt32LE(checksum, 4)
		descriptor.writeUInt32LE(size, 8)
		descriptor.writeUInt32LE(size, 12)
		yield descriptor
		offset += local.length + name.length + size + descriptor.length

		const directory = Buffer.alloc(46)
		directory.writeUInt32LE(0x02014b50, 0)
		directory.writeUInt16LE(20, 4)
		directory.writeUInt16LE(20, 6)
		directory.writeUInt16LE(flags, 8)
		directory.writeUInt32LE(checksum, 16)
		directory.writeUInt32LE(size, 20)
		directory.writeUInt32LE(size, 24)
		directory.writeUInt16LE(name.length, 28)
		directory.writeUInt32LE(start, 42)
		central.push(directory, name)
	}

	const directory = Buffer.concat(central)
	const end = Buffer.alloc(22)
	end.writeUInt32LE(0x06054b50, 0)
	end.writeUInt16LE(entries.length, 8)
	end.writeUInt16LE(entries.length, 10)
	end.writeUInt32LE(directory.length, 12)
	end.writeUInt32LE(offset, 16)
	yield directory
	yield end
}
