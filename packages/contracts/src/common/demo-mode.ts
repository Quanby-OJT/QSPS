/**
 * RON-290: the one DEMO_MODE rule, shared by every reader.
 *
 * DEMO_MODE is on only when its value, with surrounding spaces removed, is
 * `true` or `1` in any letter case. Anything else, including unset or empty,
 * is off. Off by default.
 *
 * Readers (all delegate here, so the rule cannot drift):
 * - `apps/backend/src/config/demo-mode.ts` (`isDemoModeValue`, used by `env.config.ts`)
 * - `packages/auth/src/demo-mode.ts` (`isDemoMode`, demo SMS adapter and inbox)
 * - `packages/db/src/seed-guard.ts` (`isDemoMode`, seeding)
 *
 * It lives in `@repo/contracts` because that is the one package all three
 * already depend on (`@repo/auth` -> `@repo/db` -> `@repo/contracts`), so no
 * new dependency edge and no cycle.
 */
export function isDemoModeValue(raw: string | undefined | null): boolean {
	if (raw === undefined || raw === null) return false
	const value = raw.trim().toLowerCase()
	return value === "true" || value === "1"
}

/**
 * The shared test table for the rule. Every reader's spec runs these exact
 * inputs, so a reader that drifts from the rule fails its own test suite.
 */
export const DEMO_MODE_RULE_CASES: {
	readonly on: readonly string[]
	readonly off: readonly (string | undefined)[]
} = {
	on: ["true", "TRUE", "True", "1", " true", "true ", " 1 ", "\ttrue\n"],
	off: [undefined, "", " ", "false", "0", "yes", "on", "2", "truthy", "t rue", "true1"],
}

/**
 * RON-290: provider codes that only ever belong to simulators: the original
 * fake gateway and the demo brands (`demo-gcash`, `demo-maya`, ...). A
 * payment through one of them is stored with `is_simulated = true`. Same rule
 * as the backfill in the `demo_payments_schema` migration.
 */
export function isSimulatedProviderCode(code: string): boolean {
	return code === "fake" || code.startsWith("demo-")
}
