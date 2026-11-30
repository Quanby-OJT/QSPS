import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, eq } from "drizzle-orm"

import { legacyCodeMappings } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"

import type { DbTx, LegacyCodeMappingInput, LegacyImportOutcome } from "./import-rules"

/**
 * MIG-3: writes one legacy code mapping inside the import job's transaction,
 * matched on kind and legacy code. The same mapping again is skipped; a code
 * already mapped to another record is refused (the row is marked invalid).
 */
@Injectable()
export class LegacyCodeMappingsService {
	constructor(private readonly auditService: AuditService) {}

	async importLegacy(
		tx: DbTx,
		input: LegacyCodeMappingInput,
		actorId: string | null
	): Promise<LegacyImportOutcome> {
		const [existing] = await tx
			.select({ id: legacyCodeMappings.id, targetId: legacyCodeMappings.targetId })
			.from(legacyCodeMappings)
			.where(
				and(
					eq(legacyCodeMappings.kind, input.kind),
					eq(legacyCodeMappings.legacyCode, input.legacyCode)
				)
			)
			.limit(1)
		if (existing) {
			if (existing.targetId === input.targetId) {
				return { outcome: "skipped", targetId: String(existing.id) }
			}
			throw new ORPCError("CONFLICT", {
				message: `${input.legacyCode} is already mapped to another ${input.kind}`,
			})
		}

		const now = new Date()
		const [row] = await tx
			.insert(legacyCodeMappings)
			.values({
				kind: input.kind,
				legacyCode: input.legacyCode,
				targetId: input.targetId,
				createdBy: actorId,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoNothing()
			.returning({ id: legacyCodeMappings.id })
		if (!row) {
			throw new ORPCError("CONFLICT", {
				message: `${input.legacyCode} is already mapped to another ${input.kind}`,
			})
		}

		await this.auditService.record(
			{
				domain: "migration",
				action: "legacy_code_mapping.import",
				actorId,
				targetType: "legacy_code_mapping",
				targetId: String(row.id),
				oldValue: null,
				newValue: { kind: input.kind, legacyCode: input.legacyCode, targetId: input.targetId },
			},
			tx
		)
		return { outcome: "imported", targetId: String(row.id) }
	}
}
