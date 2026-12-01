/**
 * MIG-5 safety checks shared by the scripts (ticket technical notes: scripts
 * run against a restored copy, never the live legacy system; the dump is
 * personal data).
 */

/** Database names QSPS itself uses; the legacy reader must never point at one. */
const QSPS_DATABASE_HINTS = ["qsps", "postgres"]

export interface ConnectionCheck {
	ok: boolean
	problem?: string
	host: string
	database: string
}

/**
 * The legacy URL must point at a restored copy on this machine or a host the
 * operator names in LEGACY_ALLOWED_HOSTS, and never at a QSPS database.
 */
export function checkLegacyUrl(url: string, allowedHosts: readonly string[] = []): ConnectionCheck {
	let parsed: URL
	try {
		parsed = new URL(url)
	} catch {
		return { ok: false, problem: "LEGACY_DATABASE_URL is not a valid URL", host: "", database: "" }
	}
	const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase()
	const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""))
	const local = ["localhost", "127.0.0.1", "::1"].includes(host)
	if (!local && !allowedHosts.map(h => h.toLowerCase()).includes(host)) {
		return {
			ok: false,
			problem: `${host} is not this machine. Restore the dump locally, or list the restore host in LEGACY_ALLOWED_HOSTS. Never point this at the live legacy system.`,
			host,
			database,
		}
	}
	if (
		database === "" ||
		QSPS_DATABASE_HINTS.some(hint => database.toLowerCase().startsWith(hint))
	) {
		return {
			ok: false,
			problem: `"${database || "(none)"}" looks like a QSPS or default database. Name the restored legacy copy explicitly, e.g. legacy_restore.`,
			host,
			database,
		}
	}
	return { ok: true, host, database }
}

/** Rehearsals run against a local or staging QSPS only, never production. */
export function checkQspsApiUrl(url: string): { ok: boolean; problem?: string } {
	let parsed: URL
	try {
		parsed = new URL(url)
	} catch {
		return { ok: false, problem: "QSPS_API_URL is not a valid URL" }
	}
	const host = parsed.hostname.toLowerCase()
	const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host)
	const staging = /(^|[.-])(staging|stage|dev|test|qa|rehearsal)([.-]|$)/.test(host)
	return local || staging
		? { ok: true }
		: {
				ok: false,
				problem: `${host} is neither local nor a staging host. Rehearse on a staging copy only.`,
			}
}
