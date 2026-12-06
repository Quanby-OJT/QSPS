import { isDemoModeValue as sharedIsDemoModeValue } from "@repo/contracts/demo-mode"

/**
 * RON-290: the one switch that turns every simulator on (simulated payment
 * gateways, the demo settlement generator, the demo SMS inbox).
 *
 * The rule itself lives in `@repo/contracts` (`isDemoModeValue`) and is shared
 * with `packages/db/src/seed-guard.ts` and `packages/auth/src/demo-mode.ts`:
 * DEMO_MODE is on only when its value, with surrounding spaces removed, is
 * `true` or `1` in any letter case. Anything else, including unset or empty,
 * is off. Off by default.
 *
 * Kept free of `env.config.ts` so the rule can be tested without the app's
 * environment validation.
 */
export function isDemoModeValue(raw: string | undefined | null): boolean {
	return sharedIsDemoModeValue(raw)
}

/** What the web, kiosk and mobile banner says when DEMO_MODE is on and no text was set. */
export const DEFAULT_DEMO_BANNER_TEXT =
	"DEMO MODE - payments and messages are simulated. No real money moves."

/**
 * The warning logged at startup when DEMO_MODE is on in a production build.
 * Not a hard block (decision 2, 5 Dec 2026): the switch is explicit, so the
 * server still starts, but nobody can miss it in the logs. Null when there is
 * nothing to warn about.
 */
export function demoModeStartupWarning(nodeEnv: string, demoMode: boolean): string | null {
	if (!demoMode) return null
	if (nodeEnv === "production") {
		return (
			"DEMO_MODE is ON while NODE_ENV=production. Simulated payment gateways, the demo " +
			"settlement generator and the demo SMS inbox are active, the Email / SMS sign-in code is " +
			"always 123456, and every simulated record is " +
			"flagged is_simulated. This must be turned off before a real go-live " +
			"(see docs/demo/DEMO-MODE.md, go-live checklist)."
		)
	}
	return null
}
