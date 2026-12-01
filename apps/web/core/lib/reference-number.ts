/**
 * Formats a Reference Number as it is typed: QSPS-YYMMDD-XXXXXX (QSPS, the
 * booking date, then six letters or digits). Uppercase, dashes added, and
 * nothing past the 18th character. Old-system references such as
 * BOQ-2026-0100 keep their own shape and are only uppercased.
 */
export const REFERENCE_NUMBER_LENGTH = 18

export function formatReferenceInput(raw: string): string {
	const upper = raw.toUpperCase().replace(/\s+/g, "")
	const chars = upper.replace(/[^A-Z0-9]/g, "")
	if (!"QSPS".startsWith(chars.slice(0, 4))) return upper.slice(0, 32)
	return [chars.slice(0, 4), chars.slice(4, 10), chars.slice(10, 16)].filter(Boolean).join("-")
}
