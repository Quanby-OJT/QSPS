import { codeMappingRecords, unmappedCodes, type CodeMap } from "./code-map"
import type {
	LegacyBookingItemRow,
	LegacyCertificateRow,
	LegacyClientRow,
	LegacyPaymentRow,
} from "./legacy-schema"
import {
	mapBookingItem,
	mapCertificate,
	mapClient,
	mapPayment,
	type Mapped,
	type StagingEntity,
	type StagingRecord,
} from "./transform"

export interface LegacyRows {
	clients: LegacyClientRow[]
	bookingItems: LegacyBookingItemRow[]
	payments: LegacyPaymentRow[]
	certificates: LegacyCertificateRow[]
}

// A type alias, not an interface, so it can be written by toCsv.
export type UnmappedRow = {
	entity: StagingEntity
	legacy_id: string
	reason: string
}

export interface Staging {
	records: Record<StagingEntity, StagingRecord[]>
	unmapped: UnmappedRow[]
	/** Legacy codes used by bookings or documents that config/code-map.json does not cover. */
	missingCodes: { kind: "location" | "service"; code: string }[]
}

function split(entity: StagingEntity, results: Mapped[], unmapped: UnmappedRow[]): StagingRecord[] {
	const records: StagingRecord[] = []
	for (const result of results) {
		if (result.ok) records.push(result.record)
		else unmapped.push({ entity, legacy_id: result.legacyId, reason: result.reason })
	}
	return records
}

/**
 * MIG-5: every legacy row as staging records, or as an unmapped row with the
 * reason. Records that the importer will refuse for a reference (an unmapped
 * code, a booking whose client was not mapped) stay in the files: the dry-run
 * names them, which is what the rehearsal measures.
 */
export function buildStaging(rows: LegacyRows, codeMap: CodeMap): Staging {
	const unmapped: UnmappedRow[] = []
	const records: Record<StagingEntity, StagingRecord[]> = {
		users: split("users", rows.clients.map(mapClient), unmapped),
		code_mappings: codeMappingRecords(codeMap),
		bookings: split("bookings", rows.bookingItems.map(mapBookingItem), unmapped),
		payments: split("payments", rows.payments.map(mapPayment), unmapped),
		documents: split("documents", rows.certificates.map(mapCertificate), unmapped),
	}
	const missingCodes = unmappedCodes(codeMap, {
		location: [...records.bookings, ...records.documents].map(r => r.location_code ?? ""),
		service: records.bookings.map(r => r.service_code ?? ""),
	})
	return { records, unmapped, missingCodes }
}
