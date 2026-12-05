import { booleanFromEnv } from "./mailer/bool-schema.js"

/**
 * Email verification switches, kept apart from `authEnv` so a test can parse
 * them without the rest of the auth environment (RON-255).
 */
export const emailVerificationEnv = {
	EMAIL_VERIFICATION_ENABLED: booleanFromEnv.optional().default(true),
	// The PRD records this business decision as "verification required".
	// Defaulting it off meant an unverified address could sign in, which is
	// the opposite of what was agreed.
	EMAIL_VERIFICATION_REQUIRED: booleanFromEnv.optional().default(true),
}
