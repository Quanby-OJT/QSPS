import { crc32, deflateSync } from "node:zlib"

/**
 * A tiny PNG writer for placeholder demo images (announcement media): a
 * background with a lighter horizontal band. No dependency, no text.
 */

type Rgb = readonly [number, number, number]

function chunk(type: string, data: Buffer): Buffer {
	const length = Buffer.alloc(4)
	length.writeUInt32BE(data.length)
	const body = Buffer.concat([Buffer.from(type, "ascii"), data])
	const crc = Buffer.alloc(4)
	crc.writeUInt32BE(crc32(body))
	return Buffer.concat([length, body, crc])
}

export function placeholderPng(width: number, height: number, background: Rgb, band: Rgb): Buffer {
	const header = Buffer.alloc(13)
	header.writeUInt32BE(width, 0)
	header.writeUInt32BE(height, 4)
	header[8] = 8 // bit depth
	header[9] = 2 // truecolour RGB
	header[10] = 0
	header[11] = 0
	header[12] = 0

	const rowLength = width * 3 + 1
	const raw = Buffer.alloc(rowLength * height)
	for (let y = 0; y < height; y += 1) {
		const colour = y > height * 0.4 && y < height * 0.6 ? band : background
		raw[y * rowLength] = 0 // filter: none
		for (let x = 0; x < width; x += 1) {
			const offset = y * rowLength + 1 + x * 3
			raw[offset] = colour[0]
			raw[offset + 1] = colour[1]
			raw[offset + 2] = colour[2]
		}
	}

	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(raw)),
		chunk("IEND", Buffer.alloc(0)),
	])
}
