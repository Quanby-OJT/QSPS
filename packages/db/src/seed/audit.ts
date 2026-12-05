import { createHash } from "node:crypto"
import { asc, desc, eq, inArray, like, sql } from "drizzle-orm"

import { auditLog, roles, userRoles } from "../schema.js"
import type { SeedTx } from "./context.js"

/**
 * Audit history for the demo (RON-283 AC5), written so the FND-3 hash chain
 * still verifies (`pnpm audit:verify`).
 *
 * The hash is a copy of `computeEntryHash` in
 * apps/backend/src/common/audit/audit-chain.ts (CHAIN_VERSION 1). `@repo/db`
 * cannot import the backend, so audit.spec.ts pins the output for a fixed
 * entry; if the backend's hash ever changes, that spec must change with it.
 *
 * The table is append-only (a trigger refuses UPDATE and DELETE), so rows are
 * only ever added. Each seeded row carries `user_agent = qsps-demo-seed/<key>`:
 * that marks it as demo data and lets a re-run skip what is already there.
 */

const CHAIN_VERSION = 1
export const SEED_USER_AGENT_PREFIX = "qsps-demo-seed/"

export interface SeedAuditEntry {
	/** Stable per entry; a re-run with the same key writes nothing. */
	key: string
	domain: string
	action: string
	outcome?: "success" | "denied"
	actorId: string | null
	targetType: string | null
	targetId: string | null
	oldValue?: unknown
	newValue?: unknown
	reason?: string | null
	createdAt: Date
}

interface HashedFields {
	domain: string
	action: string
	outcome: "success" | "denied"
	actorId: string | null
	actorRole: string | null
	targetType: string | null
	targetId: string | null
	oldValue: unknown
	newValue: unknown
	reason: string | null
	ipAddress: string | null
	userAgent: string | null
	createdAt: Date
}

function normalizeJson(value: unknown): unknown {
	if (value === undefined || value === null) return null
	return JSON.parse(JSON.stringify(value)) as unknown
}

function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical)
	if (value !== null && typeof value === "object") {
		const record = value as Record<string, unknown>
		return Object.fromEntries(
			Object.keys(record)
				.sort()
				.map(key => [key, canonical(record[key])])
		)
	}
	return value
}

/** Same as the backend's `computeEntryHash`. */
export function computeSeedEntryHash(prevHash: string | null, fields: HashedFields): string {
	const payload = canonical({
		v: CHAIN_VERSION,
		prevHash,
		domain: fields.domain,
		action: fields.action,
		outcome: fields.outcome,
		actorId: fields.actorId,
		actorRole: fields.actorRole,
		targetType: fields.targetType,
		targetId: fields.targetId,
		oldValue: normalizeJson(fields.oldValue),
		newValue: normalizeJson(fields.newValue),
		reason: fields.reason,
		ipAddress: fields.ipAddress,
		userAgent: fields.userAgent,
		createdAt: fields.createdAt.toISOString(),
	})
	return createHash("sha256").update(JSON.stringify(payload)).digest("hex")
}

/**
 * Append the entries that are not there yet, oldest first, chained to the
 * newest existing row. Takes the same advisory lock as `AuditService.record`.
 * Returns how many rows were written.
 */
export async function writeSeedAuditEntries(
	tx: SeedTx,
	entries: readonly SeedAuditEntry[]
): Promise<number> {
	await tx.execute(sql`select pg_advisory_xact_lock(hashtext('qsps.audit_log'))`)

	const existing = new Set(
		(
			await tx
				.select({ userAgent: auditLog.userAgent })
				.from(auditLog)
				.where(like(auditLog.userAgent, `${SEED_USER_AGENT_PREFIX}%`))
		).map(row => row.userAgent)
	)
	const pending = entries
		.filter(entry => !existing.has(`${SEED_USER_AGENT_PREFIX}${entry.key}`))
		.slice()
		.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.key.localeCompare(b.key))
	if (pending.length === 0) return 0

	const actorIds = [...new Set(pending.map(entry => entry.actorId).filter(id => id !== null))]
	const roleRows =
		actorIds.length === 0
			? []
			: await tx
					.select({ userId: userRoles.userId, name: roles.name })
					.from(userRoles)
					.innerJoin(roles, eq(roles.id, userRoles.roleId))
					.where(inArray(userRoles.userId, actorIds))
	const roleNamesByUser = new Map<string, string[]>()
	for (const row of roleRows) {
		roleNamesByUser.set(row.userId, [...(roleNamesByUser.get(row.userId) ?? []), row.name])
	}
	const actorRole = (actorId: string | null): string | null => {
		if (actorId === null) return null
		const names = roleNamesByUser.get(actorId)
		return names && names.length > 0 ? [...names].sort().join(", ") : null
	}

	const [last] = await tx
		.select({ entryHash: auditLog.entryHash })
		.from(auditLog)
		.orderBy(desc(auditLog.id))
		.limit(1)
	let prevHash = last?.entryHash ?? null

	// One row per INSERT keeps ids in exactly the order the chain was computed.
	for (const entry of pending) {
		const fields: HashedFields = {
			domain: entry.domain,
			action: entry.action,
			outcome: entry.outcome ?? "success",
			actorId: entry.actorId,
			actorRole: actorRole(entry.actorId),
			targetType: entry.targetType,
			targetId: entry.targetId,
			oldValue: normalizeJson(entry.oldValue),
			newValue: normalizeJson(entry.newValue),
			reason: entry.reason ?? null,
			ipAddress: null,
			userAgent: `${SEED_USER_AGENT_PREFIX}${entry.key}`,
			createdAt: entry.createdAt,
		}
		const entryHash = computeSeedEntryHash(prevHash, fields)
		await tx.insert(auditLog).values({ ...fields, prevHash, entryHash })
		prevHash = entryHash
	}

	return pending.length
}

/** Seeded audit rows, oldest first (used by the counts summary and the DB spec). */
export async function countSeedAuditRows(tx: SeedTx): Promise<number> {
	const rows = await tx
		.select({ id: auditLog.id })
		.from(auditLog)
		.where(like(auditLog.userAgent, `${SEED_USER_AGENT_PREFIX}%`))
		.orderBy(asc(auditLog.id))
	return rows.length
}
