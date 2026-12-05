/**
 * RON-289: the DEMO_MODE switch as the auth package reads it.
 *
 * Same rule as every other reader (RON-290): on when the value is `true` or
 * `1`, ignoring case and surrounding spaces; off for anything else, including
 * unset. The backend's own reader is unified with this one at integration.
 */
export function isDemoMode(environment: NodeJS.ProcessEnv = process.env): boolean {
	const value = environment.DEMO_MODE?.trim().toLowerCase()
	return value === "true" || value === "1"
}
