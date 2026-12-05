import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"

import { computeSeedEntryHash } from "./audit.js"

// The seed's copy of the backend audit hash (audit-chain.ts computeEntryHash,
// CHAIN_VERSION 1). The expected value is built here from the documented
// recipe: sha256 of JSON with keys sorted at every level.

const fields = {
	domain: "settings",
	action: "policy.update",
	outcome: "success" as const,
	actorId: "demo-staff-admin2",
	actorRole: "Super Admin",
	targetType: "policy",
	targetId: "booking.hold_minutes",
	oldValue: { value: 60, isDefault: true },
	newValue: { value: 45 },
	reason: null,
	ipAddress: null,
	userAgent: "qsps-demo-seed/policy:booking.hold_minutes",
	createdAt: new Date("2026-06-01T01:02:03.456Z"),
}

describe("computeSeedEntryHash", () => {
	it("hashes the canonical (sorted-key) JSON of the version, previous hash and fields", () => {
		const expected = createHash("sha256")
			.update(
				JSON.stringify({
					action: "policy.update",
					actorId: "demo-staff-admin2",
					actorRole: "Super Admin",
					createdAt: "2026-06-01T01:02:03.456Z",
					domain: "settings",
					ipAddress: null,
					newValue: { value: 45 },
					oldValue: { isDefault: true, value: 60 },
					outcome: "success",
					prevHash: "abc",
					reason: null,
					targetId: "booking.hold_minutes",
					targetType: "policy",
					userAgent: "qsps-demo-seed/policy:booking.hold_minutes",
					v: 1,
				})
			)
			.digest("hex")

		expect(computeSeedEntryHash("abc", fields)).toBe(expected)
	})

	it("chains: a different previous hash gives a different entry hash", () => {
		expect(computeSeedEntryHash(null, fields)).not.toBe(computeSeedEntryHash("abc", fields))
	})
})
