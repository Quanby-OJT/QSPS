import { openAPI, twoFactor } from "better-auth/plugins"

/** Name shown next to the account in authenticator apps (AUTH-2). */
export const MFA_ISSUER = "QSPS · Bureau of Quarantine"

/** Minutes an emailed one-time code stays valid. */
export const MFA_EMAIL_CODE_MINUTES = 5

export interface AuthPluginOptions {
	/**
	 * Delivers an emailed one-time sign-in code (AUTH-2). `createAuth` passes
	 * the real mailer. Left out in tests and the schema CLI, where no code is
	 * ever sent.
	 */
	sendTwoFactorOtp?: (input: { userId: string; email: string; otp: string }) => Promise<void>
	/**
	 * Demo only: when set, every Email / SMS two-step code is this value
	 * instead of a random one. The code is still sent (or logged by the demo
	 * SMS inbox), still expires, and still counts wrong attempts. `createAuth`
	 * sets it only when DEMO_MODE is on (`demoTwoFactorOtp` in `demo-mode.ts`).
	 * Left out, the plugin behaves exactly as before: a random code, stored
	 * encrypted. Authenticator (TOTP) and recovery codes are never affected.
	 */
	fixedTwoFactorOtp?: string
}

/**
 * Where the Email / SMS code is stored, and what the user is sent.
 *
 * Better Auth 1.7 always generates a random code and has no `generateOTP`
 * hook, so the demo code is applied on both sides of that random value: the
 * stored value is the fixed code (via a custom `storeOTP`), and the code
 * handed to `sendOTP` is the fixed code too. Verification then compares the
 * user's input with the fixed code in constant time, through the plugin's
 * own expiry, attempt counter and lockout.
 *
 * The fixed code is public by design (it is printed in the demo docs), so
 * there is nothing to encrypt; `decrypt` returns it as stored.
 */
function otpStorage(fixedOtp: string | undefined) {
	if (fixedOtp === undefined) return "encrypted" as const
	return {
		encrypt: async (_randomOtp: string) => fixedOtp,
		decrypt: async (stored: string) => stored,
	}
}

/**
 * Plugins for the shared Better Auth instance.
 *
 * - Two-factor (AUTH-2, TOR §VIII.1–2): authenticator app (TOTP), emailed
 *   one-time code, and single-use recovery codes. Always registered. Whether
 *   a user must use it (staff) or may (clients) is decided by the app, not
 *   the plugin.
 * - The openAPI reference is a debug surface. It is registered only when docs
 *   are enabled, and `createAuth` passes `isApiDocsEnabled(...)` so the plugin
 *   follows the same rule as the backend.
 *
 * Kept out of `config.ts` so the list can be asserted without a database
 * connection or `createEnv()`.
 */
export function buildAuthPlugins(docsEnabled: boolean, options: AuthPluginOptions = {}) {
	const fixedOtp = options.fixedTwoFactorOtp
	return [
		twoFactor({
			issuer: MFA_ISSUER,
			otpOptions: {
				period: MFA_EMAIL_CODE_MINUTES,
				storeOTP: otpStorage(fixedOtp),
				sendOTP: async ({ user, otp }) => {
					await options.sendTwoFactorOtp?.({
						userId: user.id,
						email: user.email,
						otp: fixedOtp ?? otp,
					})
				},
			},
			backupCodeOptions: { amount: 10, length: 10 },
			// TOR §VIII / AUTH-2: five wrong codes in a row lock the challenge
			// for a cooling-off period. Counts across factors; a correct code resets it.
			accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 15 * 60 },
		}),
		...(docsEnabled ? [openAPI({ path: "/reference" })] : []),
	]
}
