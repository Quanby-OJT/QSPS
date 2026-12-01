import type { Metadata } from "next"

import { LegacyVerification } from "@/features/certificates/components/legacy-verification"

export const metadata: Metadata = {
	title: "Verify an older document",
	robots: { index: false, follow: false },
}

/**
 * MIG-4: where documents issued before QSPS are checked. Old verification URLs
 * are redirected here with their path and query kept (the domain redirect is a
 * DevOps task), so /verify/legacy/<old path>?<old query> becomes the content
 * the server reads the legacy id from. `?qr=` carries a scanned code as is.
 * With neither, the page shows the manual check by number and birth date.
 */
export default async function LegacyVerifyPage({
	params,
	searchParams,
}: {
	params: Promise<{ path?: string[] }>
	searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
	const [{ path }, query] = await Promise.all([params, searchParams])
	return <LegacyVerification content={legacyContent(path ?? [], query)} />
}

function legacyContent(
	path: string[],
	query: Record<string, string | string[] | undefined>
): string | null {
	const scanned = query.qr
	if (typeof scanned === "string") return scanned.trim() || null

	const search = new URLSearchParams()
	for (const [name, value] of Object.entries(query)) {
		for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
			search.append(name, item)
		}
	}
	const pathText = path.map(segment => encodeURIComponent(segment)).join("/")
	const queryText = search.toString()
	if (pathText === "" && queryText === "") return null
	return `/${pathText}${queryText ? `?${queryText}` : ""}`
}
