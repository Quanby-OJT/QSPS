import { createHash } from "node:crypto"

/**
 * Deterministic randomness for the demo seed: the same seed string always
 * produces the same dataset, so two runs on the same day agree row for row.
 * Not for anything secret — tokens and kiosk keys use `node:crypto` directly.
 */
export class SeedRandom {
	private state: number

	constructor(seed: string) {
		this.state = createHash("sha256").update(seed).digest().readUInt32LE(0)
	}

	/** Uniform in [0, 1). mulberry32. */
	next(): number {
		this.state = (this.state + 0x6d2b79f5) | 0
		let t = this.state
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}

	/** Integer in [min, max]. */
	int(min: number, max: number): number {
		return min + Math.floor(this.next() * (max - min + 1))
	}

	chance(probability: number): boolean {
		return this.next() < probability
	}

	pick<T>(items: readonly T[]): T {
		const item = items[Math.floor(this.next() * items.length)]
		if (item === undefined) throw new Error("pick() from an empty list")
		return item
	}

	/** Pick by weight: `[[value, weight], …]`. */
	weighted<T>(entries: ReadonlyArray<readonly [T, number]>): T {
		const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
		let roll = this.next() * total
		for (const [value, weight] of entries) {
			roll -= weight
			if (roll < 0) return value
		}
		const last = entries.at(-1)
		if (!last) throw new Error("weighted() from an empty list")
		return last[0]
	}
}

/** Same alphabet as the backend's booking references (no I, O, 0, 1). */
const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

/** Six reference characters derived from a stable key, so a re-run finds the same booking. */
export function stableReferenceSuffix(key: string): string {
	const digest = createHash("sha256").update(`qsps-demo-seed:${key}`).digest()
	let suffix = ""
	for (let index = 0; index < 6; index += 1) {
		suffix += REFERENCE_ALPHABET[(digest[index] ?? 0) % REFERENCE_ALPHABET.length]
	}
	return suffix
}
