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

/** The Email / SMS two-step code every staff member uses while DEMO_MODE is on. */
export const DEMO_TWO_FACTOR_OTP = "123456"

/**
 * The fixed Email / SMS two-step code for a demo, or `undefined` when
 * DEMO_MODE is off (random codes, as always). `createAuth` passes the result
 * to `buildAuthPlugins` as `fixedTwoFactorOtp`. Two-step sign-in itself stays
 * mandatory for staff; only the code becomes predictable. Authenticator (TOTP)
 * and recovery codes are unaffected.
 */
export function demoTwoFactorOtp(environment: NodeJS.ProcessEnv = process.env): string | undefined {
	return isDemoMode(environment) ? DEMO_TWO_FACTOR_OTP : undefined
}
