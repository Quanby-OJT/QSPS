import { randomBytes, scryptSync } from "node:crypto"

/**
 * Better Auth's scrypt encoding (`saltHex:keyHex`), the same as `hashPassword`
 * in seed.ts and seed-e2e-users.ts.
 */
export function hashSeedPassword(password: string): string {
	const saltHex = randomBytes(16).toString("hex")
	const key = scryptSync(password.normalize("NFKC"), saltHex, 64, {
		N: 16384,
		r: 16,
		p: 1,
		maxmem: 128 * 16384 * 16 * 2,
	})

	return `${saltHex}:${key.toString("hex")}`
}
