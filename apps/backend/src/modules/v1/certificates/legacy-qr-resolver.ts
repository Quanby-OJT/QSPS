/**
 * MIG-4: reads a legacy document's id out of what its QR code holds.
 *
 * The old system's QR format is unknown until hand-over, so this is a small
 * strategy: `DocumentService` asks the resolver for a `legacy_id` and looks
 * that up. MIG-5 adds the implementation for the real format once BOQ supplies
 * sample codes; until then `GenericLegacyQrResolver` handles the common
 * shapes (a bare identifier, or a URL carrying it).
 */
export interface LegacyQrResolver {
	/** The `legacy_id` the content names, or null when it names none. Never throws. */
	resolve(content: string): string | null
}

/** Nest injection token for the resolver in use. */
export const LEGACY_QR_RESOLVER = Symbol("LEGACY_QR_RESOLVER")

/** Longest `legacy_id` the import accepts (same limit as every legacy id, MIG-1). */
const MAX_LEGACY_ID = 100
/** What a legacy id may look like inside a QR code or URL. */
const LEGACY_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/
/** Query parameters an old verification URL is likely to carry the id in, most specific first. */
const ID_PARAMETERS = ["legacy_id", "document_id", "doc_id", "docid", "id", "ref", "code", "q"]
/** Placeholder origin for reading a bare path such as "/verify.php?id=123". */
const RELATIVE_BASE = "http://legacy.invalid"

function asLegacyId(value: string | null | undefined): string | null {
	const text = value?.trim() ?? ""
	return text.length > 0 && text.length <= MAX_LEGACY_ID && LEGACY_ID_PATTERN.test(text)
		? text
		: null
}

function looksLikeUrl(content: string): boolean {
	return (
		/^[a-z][a-z0-9+.-]*:\/\//i.test(content) || content.startsWith("/") || content.includes("?")
	)
}

/**
 * Placeholder until MIG-5 knows the real format:
 * - a bare identifier ("BOQ-2019-000123") is the id itself;
 * - a URL or path ("https://old.example/verify?id=BOQ-2019-000123",
 *   "/verify/BOQ-2019-000123") gives its first known id parameter, else its
 *   last path segment.
 */
export class GenericLegacyQrResolver implements LegacyQrResolver {
	resolve(content: string): string | null {
		const text = content.trim()
		if (text === "") return null
		if (!looksLikeUrl(text)) return asLegacyId(text)

		let url: URL
		try {
			url = new URL(text, RELATIVE_BASE)
		} catch {
			return null
		}
		for (const name of ID_PARAMETERS) {
			const found = asLegacyId(url.searchParams.get(name))
			if (found) return found
		}
		const segments = url.pathname.split("/").filter(Boolean)
		const last = segments.at(-1)
		if (!last) return null
		let decoded: string
		try {
			decoded = decodeURIComponent(last)
		} catch {
			return null
		}
		// "verify.php" is the page, not the document.
		return /\.(php|aspx?|jsp|html?)$/i.test(decoded) ? null : asLegacyId(decoded)
	}
}
