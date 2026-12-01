import type { StagingRecord } from "./transform"

/**
 * MIG-5: which QSPS Location and Service each legacy code means. Kept by hand
 * in config/code-map.json (copy code-map.sample.json), agreed with BOQ: a
 * legacy code is never matched to a QSPS code by guessing. Written out as the
 * `code_mappings` staging file (MIG-3).
 */
export interface CodeMap {
	location: Record<string, string>
	service: Record<string, string>
}

export function parseCodeMap(json: unknown): CodeMap {
	const value = json as Partial<Record<keyof CodeMap, unknown>> | null
	const read = (kind: keyof CodeMap): Record<string, string> => {
		const entries = value?.[kind]
		if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
			throw new Error(`code map: "${kind}" must be an object of legacy code to QSPS code`)
		}
		const result: Record<string, string> = {}
		for (const [legacy, qsps] of Object.entries(entries)) {
			if (typeof qsps !== "string" || qsps.trim() === "" || legacy.trim() === "") {
				throw new Error(`code map: ${kind} "${legacy}" needs a QSPS code`)
			}
			result[legacy.trim().toUpperCase()] = qsps.trim().toUpperCase()
		}
		return result
	}
	return { location: read("location"), service: read("service") }
}

export function codeMappingRecords(map: CodeMap): StagingRecord[] {
	return (["location", "service"] as const).flatMap(kind =>
		Object.entries(map[kind]).map(([legacy_code, qsps_code]) => ({ kind, legacy_code, qsps_code }))
	)
}

/** Legacy codes the extracted records use that the code map does not cover. */
export function unmappedCodes(
	map: CodeMap,
	used: { location: Iterable<string>; service: Iterable<string> }
): { kind: "location" | "service"; code: string }[] {
	const missing: { kind: "location" | "service"; code: string }[] = []
	for (const kind of ["location", "service"] as const) {
		for (const code of new Set(used[kind])) {
			if (!(code in map[kind])) missing.push({ kind, code })
		}
	}
	return missing.sort((a, b) => `${a.kind}:${a.code}`.localeCompare(`${b.kind}:${b.code}`))
}
