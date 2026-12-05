import { describe, expect, it } from "vitest"
import { z } from "zod"

import { emailVerificationEnv } from "./email-verification-env.js"

const schema = z.object(emailVerificationEnv)

// RON-255 (R061, R064, R081): the PRD decision is "verification required".
// The README and .env.example document this default; keep it true.
describe("email verification env defaults", () => {
	it("requires and sends verification when the variables are unset", () => {
		expect(schema.parse({})).toEqual({
			EMAIL_VERIFICATION_ENABLED: true,
			EMAIL_VERIFICATION_REQUIRED: true,
		})
	})

	it("still lets an environment turn the requirement off explicitly", () => {
		expect(schema.parse({ EMAIL_VERIFICATION_REQUIRED: "false" })).toMatchObject({
			EMAIL_VERIFICATION_REQUIRED: false,
		})
	})
})
