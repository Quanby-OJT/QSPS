import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { eq, sql } from "drizzle-orm"

import type { CreateLocationInput, Location, UpdateLocationRequest } from "@repo/contracts"
import {
	bookingItems,
	collectionReports,
	documents,
	documentSequences,
	expediteRequests,
	kioskDevices,
	legacyCodeMappings,
	locations,
	scheduleSlots,
	userScopes,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import {
	coversAll,
	inScope,
	NATIONWIDE_SCOPE,
	scopeCondition,
	type ResolvedScope,
} from "@/common/scope/scope-match"
import type {
	DbTx,
	LegacyImportOutcome,
	LegacyLocationInput,
} from "@/modules/v1/migration/import-rules"

const AUDIT_DOMAIN_LOCATIONS = "locations"

/** RON-251: what can hold a Location, with the words used in the refusal. */
const LOCATION_REFERENCE_LABELS = {
	bookings: ["booking", "bookings"],
	slots: ["schedule slot", "schedule slots"],
	scopes: ["staff scope", "staff scopes"],
	kiosks: ["kiosk", "kiosks"],
	collectionReports: ["collection report", "collection reports"],
	documents: ["issued document", "issued documents"],
	documentSequences: ["document number sequence", "document number sequences"],
	expediteRequests: ["expedite request", "expedite requests"],
	legacyCodes: ["legacy code mapping", "legacy code mappings"],
} as const

type LocationReferenceKey = keyof typeof LOCATION_REFERENCE_LABELS
type LocationReference = { key: LocationReferenceKey; count: number }

const LOCATION_REFERENCE_KEYS = Object.keys(LOCATION_REFERENCE_LABELS) as LocationReferenceKey[]

/** `Location "MNL" cannot be deleted: it has 3 bookings and 1 staff scope. Disable ...` */
export function locationInUseMessage(code: string, references: LocationReference[]): string {
	const parts = references.map(({ key, count }) => {
		const [singular, plural] = LOCATION_REFERENCE_LABELS[key]
		return `${count} ${count === 1 ? singular : plural}`
	})
	const list =
		parts.length <= 1
			? parts.join("")
			: `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
	return `Location "${code}" cannot be deleted: it has ${list}. Disable the location instead.`
}

@Injectable()
export class LocationsService {
	constructor(private readonly auditService: AuditService) {}

	/** Staff list. ADM-2: limited to the Locations in the caller's Scope. */
	async list(scope: ResolvedScope = NATIONWIDE_SCOPE): Promise<Location[]> {
		return db
			.select()
			.from(locations)
			.where(scopeCondition(scope, { locationId: locations.id }))
			.orderBy(locations.name)
	}

	async listAvailable(): Promise<Location[]> {
		return db.select().from(locations).where(eq(locations.isActive, true)).orderBy(locations.name)
	}

	async create(
		input: CreateLocationInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<Location> {
		// ADM-2: a new Location is in nobody's Scope yet, so only a user whose
		// Scope reaches every Location may add one.
		if (!coversAll(scope, "locationId")) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_LOCATIONS,
				action: "location.create",
				outcome: "denied",
				actorId,
				targetType: "location",
				targetId: input.code,
				newValue: { code: input.code },
				reason: "outside scope",
			})
			throw new ORPCError("FORBIDDEN", {
				message: "Only an administrator for all locations can add a location",
			})
		}

		return db.transaction(async tx => {
			const [location] = await tx
				.insert(locations)
				.values({
					...input,
					isActive: true,
				})
				.onConflictDoNothing({ target: locations.code })
				.returning()

			if (!location) {
				throw new ORPCError("CONFLICT", {
					message: `Location code "${input.code}" is already in use`,
				})
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_LOCATIONS,
					action: "location.create",
					actorId,
					targetType: "location",
					targetId: location.code,
					oldValue: null,
					newValue: this.auditValue(location),
				},
				tx
			)

			return location
		})
	}

	async update(
		input: UpdateLocationRequest,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<Location> {
		return db.transaction(async tx => {
			const [current] = await tx.select().from(locations).where(eq(locations.code, input.code))
			if (!current) {
				throw new ORPCError("NOT_FOUND", { message: `Location "${input.code}" was not found` })
			}
			await this.requireInScope(current, actorId, scope)

			const next = {
				name: input.name ?? current.name,
				address: input.address ?? current.address,
				region: input.region ?? current.region,
				// CRT-3: the station's vaccination card print offsets.
				cardOffsetXMm: input.cardOffsetXMm ?? current.cardOffsetXMm,
				cardOffsetYMm: input.cardOffsetYMm ?? current.cardOffsetYMm,
			}

			const [updated] = await tx
				.update(locations)
				.set({ ...next, updatedAt: new Date() })
				.where(eq(locations.code, current.code))
				.returning()
			if (!updated) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: "Location could not be updated",
				})
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_LOCATIONS,
					action: "location.update",
					actorId,
					targetType: "location",
					targetId: current.code,
					oldValue: this.auditValue(current),
					newValue: this.auditValue(updated),
				},
				tx
			)

			return updated
		})
	}

	async setActive(
		input: { code: string; isActive: boolean },
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<Location> {
		return db.transaction(async tx => {
			const [current] = await tx.select().from(locations).where(eq(locations.code, input.code))
			if (!current) {
				throw new ORPCError("NOT_FOUND", { message: `Location "${input.code}" was not found` })
			}
			await this.requireInScope(current, actorId, scope)

			const [updated] = await tx
				.update(locations)
				.set({ isActive: input.isActive, updatedAt: new Date() })
				.where(eq(locations.code, current.code))
				.returning()
			if (!updated) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: "Location status could not be updated",
				})
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_LOCATIONS,
					action: input.isActive ? "location.enable" : "location.disable",
					actorId,
					targetType: "location",
					targetId: current.code,
					oldValue: this.auditValue(current),
					newValue: this.auditValue(updated),
				},
				tx
			)

			return updated
		})
	}

	/**
	 * RON-251 (R103): a Location is deleted only when nothing points at it.
	 * Every table with a foreign key to locations (and the legacy code
	 * mappings, which hold the id without one) is counted inside the delete
	 * transaction; any reference refuses the delete with the reasons listed
	 * and a pointer to Disable. Both outcomes are audited as `location.delete`.
	 */
	async delete(
		code: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<{ success: true; code: string }> {
		const [location] = await db.select().from(locations).where(eq(locations.code, code))
		if (!location) {
			throw new ORPCError("NOT_FOUND", { message: `Location "${code}" was not found` })
		}
		await this.requireInScope(location, actorId, scope)

		const refusal = await db.transaction(async tx => {
			// Lock the row so no booking, slot or scope can be added while we count.
			await tx.execute(
				sql`SELECT 1 FROM ${locations} WHERE ${locations.id} = ${location.id} FOR UPDATE`
			)
			const references = await this.countReferences(tx, location.id)
			if (references.length > 0) return locationInUseMessage(location.code, references)

			await tx.delete(locations).where(eq(locations.id, location.id))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_LOCATIONS,
					action: "location.delete",
					actorId,
					targetType: "location",
					targetId: location.code,
					oldValue: this.auditValue(location),
					newValue: null,
				},
				tx
			)
			return null
		})

		if (refusal) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_LOCATIONS,
				action: "location.delete",
				outcome: "denied",
				actorId,
				targetType: "location",
				targetId: location.code,
				oldValue: this.auditValue(location),
				newValue: null,
				reason: refusal,
			})
			throw new ORPCError("CONFLICT", { message: refusal })
		}
		return { success: true, code: location.code }
	}

	/** Non-zero reference counts for one Location, in a fixed, readable order. */
	private async countReferences(tx: DbTx, locationId: number): Promise<LocationReference[]> {
		const result = await tx.execute<Record<LocationReferenceKey, number>>(sql`
			SELECT
				(SELECT count(*)::int FROM ${bookingItems} WHERE ${bookingItems.locationId} = ${locationId}) AS "bookings",
				(SELECT count(*)::int FROM ${scheduleSlots} WHERE ${scheduleSlots.locationId} = ${locationId}) AS "slots",
				(SELECT count(*)::int FROM ${userScopes} WHERE ${userScopes.locationId} = ${locationId}) AS "scopes",
				(SELECT count(*)::int FROM ${kioskDevices} WHERE ${kioskDevices.locationId} = ${locationId}) AS "kiosks",
				(SELECT count(*)::int FROM ${collectionReports} WHERE ${collectionReports.locationId} = ${locationId}) AS "collectionReports",
				(SELECT count(*)::int FROM ${documents} WHERE ${documents.issuingLocationId} = ${locationId}) AS "documents",
				(SELECT count(*)::int FROM ${documentSequences} WHERE ${documentSequences.locationId} = ${locationId}) AS "documentSequences",
				(SELECT count(*)::int FROM ${expediteRequests} WHERE ${expediteRequests.locationId} = ${locationId}) AS "expediteRequests",
				(SELECT count(*)::int FROM ${legacyCodeMappings} WHERE ${legacyCodeMappings.kind} = 'location' AND ${legacyCodeMappings.targetId} = ${locationId}) AS "legacyCodes"
		`)
		const row = result.rows[0]
		if (!row) return []
		return LOCATION_REFERENCE_KEYS.map(key => ({ key, count: Number(row[key] ?? 0) })).filter(
			reference => reference.count > 0
		)
	}

	/**
	 * MIG-1: writes one legacy Location inside the import job's transaction,
	 * matched on legacy_id; one already imported is left unchanged. Throws
	 * CONFLICT when the code is taken, so the job marks the row invalid.
	 */
	async importLegacy(
		tx: DbTx,
		input: LegacyLocationInput,
		actorId: string | null
	): Promise<LegacyImportOutcome> {
		const [existing] = await tx
			.select({ id: locations.id })
			.from(locations)
			.where(eq(locations.legacyId, input.legacyId))
		if (existing) return { outcome: "skipped", targetId: String(existing.id) }

		const now = new Date()
		const [location] = await tx
			.insert(locations)
			.values({
				code: input.code,
				name: input.name,
				address: input.address,
				region: input.region,
				isActive: input.isActive,
				legacyId: input.legacyId,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoNothing()
			.returning()
		if (!location) {
			throw new ORPCError("CONFLICT", {
				message: `Location code "${input.code}" is already in use`,
			})
		}

		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_LOCATIONS,
				action: "location.import",
				actorId,
				targetType: "location",
				targetId: location.code,
				oldValue: null,
				newValue: { ...this.auditValue(location), legacyId: input.legacyId },
			},
			tx
		)
		return { outcome: "imported", targetId: String(location.id) }
	}
	/** ADM-2: a Location outside the caller's Scope answers like a missing one. */
	private async requireInScope(
		location: Location,
		actorId: string | null,
		scope: ResolvedScope
	): Promise<void> {
		if (inScope(scope, { locationId: location.id })) return
		await denyOutsideScope(this.auditService, actorId, {
			type: "location",
			id: location.code,
			notFoundMessage: `Location "${location.code}" was not found`,
		})
	}

	private auditValue(location: Location) {
		return {
			code: location.code,
			name: location.name,
			address: location.address,
			region: location.region,
			isActive: location.isActive,
			cardOffsetXMm: location.cardOffsetXMm,
			cardOffsetYMm: location.cardOffsetYMm,
		}
	}
}
