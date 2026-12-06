import { isDemoModeValue } from "@repo/contracts/demo-mode"

/**
 * RON-289: the DEMO_MODE switch as the auth package reads it.
 *
 * Delegates to the one rule in `@repo/contracts` (`isDemoModeValue`), shared
 * with the backend's `env.config.ts` and the seed guard: on when the value is
 * `true` or `1`, ignoring case and surrounding spaces; off for anything else,
 * including unset.
 */
export function isDemoMode(environment: NodeJS.ProcessEnv = process.env): boolean {
	return isDemoModeValue(environment.DEMO_MODE)
}
