import { describe, expect, it } from "vitest"

import { PRIVACY_NOTICE_VERSION, privacyConsentRequired } from "../../../common/privacy-notice"
import {
	AcceptPrivacyNoticeSchema,
	ClientProfileDetailsSchema,
	ClientProfileSchema,
	CompleteClientProfileSchema,
	UpdateClientProfileSchema,
} from "./me.schema"

const valid = {
	name: "Juan Dela Cruz",
	mobile: "0917 123 4567",
	birthDate: "1995-06-15",
	nationality: "Filipino",
	gender: "Male",
}

/** The same object without the given keys. */
function omitKeys<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
	return Object.fromEntries(
		Object.entries(value).filter(([key]) => !keys.includes(key as K))
	) as Omit<T, K>
}

describe("UpdateClientProfileSchema", () => {
	it("accepts a complete profile and normalizes the mobile number", () => {
		const result = UpdateClientProfileSchema.parse(valid)
		expect(result.mobile).toBe("09171234567")
	})

	it("accepts free-text gender, not only the listed options", () => {
		expect(UpdateClientProfileSchema.safeParse({ ...valid, gender: "Genderqueer" }).success).toBe(
			true
		)
	})

	it("accepts international mobile numbers", () => {
		expect(
			UpdateClientProfileSchema.safeParse({ ...valid, mobile: "+1-415-555-0100" }).success
		).toBe(true)
	})

	it.each([
		["a missing name", { name: "  " }],
		["a too-short mobile number", { mobile: "12345" }],
		["letters in the mobile number", { mobile: "0917-ABC-4567" }],
		["an impossible date", { birthDate: "2001-02-30" }],
		["a future birth date", { birthDate: "2999-01-01" }],
		["a non-ISO date", { birthDate: "06/15/1995" }],
		["an empty gender", { gender: "" }],
		["a missing nationality", { nationality: "" }],
	])("rejects %s", (_label, override) => {
		expect(UpdateClientProfileSchema.safeParse({ ...valid, ...override }).success).toBe(false)
	})

	// RON-295: the Account page leaves the number to the verified SMS flow.
	it("accepts a save without the mobile number", () => {
		const details = omitKeys(valid, "mobile")
		const result = UpdateClientProfileSchema.parse(details)
		expect(result).not.toHaveProperty("mobile")
	})

	// RON-295: email, role, status and ids are never changed through this endpoint.
	it.each([
		["email", { email: "someone-else@example.com" }],
		["role", { role: "Super Admin" }],
		["status", { status: "active" }],
		["a user id", { id: "user-2" }],
		["a target user id", { userId: "user-2" }],
		["the completion date", { profileCompletedAt: "2026-01-01T00:00:00Z" }],
	])("refuses a save that also sends %s", (_label, extra) => {
		const result = UpdateClientProfileSchema.safeParse({ ...valid, ...extra })
		expect(result.success).toBe(false)
		expect(result.error?.issues[0]?.code).toBe("unrecognized_keys")
	})

	it("says a future birth date is in the future, not that it is badly written", () => {
		const result = UpdateClientProfileSchema.safeParse({ ...valid, birthDate: "2999-01-01" })
		expect(result.error?.issues.map(issue => issue.message)).toEqual([
			"Birth date can't be in the future",
		])
	})

	it("says an impossible date is not a valid date", () => {
		const result = UpdateClientProfileSchema.safeParse({ ...valid, birthDate: "2001-02-30" })
		expect(result.error?.issues.map(issue => issue.message)).toEqual([
			"Enter a valid birth date (YYYY-MM-DD)",
		])
	})
})

describe("CompleteClientProfileSchema (first sign-in)", () => {
	it("still needs the mobile number", () => {
		const details = omitKeys(valid, "mobile")
		expect(CompleteClientProfileSchema.safeParse(details).success).toBe(false)
		expect(CompleteClientProfileSchema.parse(valid).mobile).toBe("09171234567")
	})
})

describe("ClientProfileDetailsSchema (Account page)", () => {
	const details = {
		name: "Juan Dela Cruz",
		birthDate: "1995-06-15",
		nationality: "Filipino",
		gender: "Male",
	}

	it("accepts the editable details and trims them", () => {
		expect(ClientProfileDetailsSchema.parse({ ...details, name: "  Juan  " }).name).toBe("Juan")
	})

	it.each([
		["an empty name", { name: "" }],
		["a future birth date", { birthDate: "2999-01-01" }],
		["an empty gender", { gender: " " }],
		["a missing nationality", { nationality: "" }],
	])("rejects %s, like registration", (_label, override) => {
		expect(ClientProfileDetailsSchema.safeParse({ ...details, ...override }).success).toBe(false)
	})
})

describe("ClientProfileSchema", () => {
	it("reads an incomplete profile with null fields", () => {
		const result = ClientProfileSchema.parse({
			name: "New Client",
			email: "new@qsps.local",
			mobile: null,
			birthDate: null,
			nationality: null,
			gender: null,
			profileCompletedAt: null,
			isComplete: false,
			privacyConsentRequired: true,
		})
		expect(result.isComplete).toBe(false)
	})

	it("reads a mobile-only account with no email (PRC-2b)", () => {
		const result = ClientProfileSchema.parse({
			name: "Walk-in Client",
			email: null,
			mobile: "09171234567",
			birthDate: "1990-02-01",
			nationality: "Filipino",
			gender: "Male",
			profileCompletedAt: null,
			isComplete: false,
			privacyConsentRequired: false,
		})
		expect(result.email).toBeNull()
	})
})

describe("Privacy Notice consent (PRC-2b)", () => {
	it("is required with no consent on record", () => {
		expect(privacyConsentRequired(null)).toBe(true)
		expect(privacyConsentRequired(undefined)).toBe(true)
		expect(privacyConsentRequired("")).toBe(true)
	})

	it("is required when the current notice is newer than the one accepted", () => {
		expect(privacyConsentRequired("2026-11-16", "2027-01-05")).toBe(true)
	})

	it("is not required for the current version", () => {
		expect(privacyConsentRequired(PRIVACY_NOTICE_VERSION)).toBe(false)
		expect(privacyConsentRequired("2027-01-05", "2027-01-05")).toBe(false)
	})

	it("accepts only the current version", () => {
		expect(
			AcceptPrivacyNoticeSchema.safeParse({ privacyNoticeVersion: PRIVACY_NOTICE_VERSION }).success
		).toBe(true)
		expect(
			AcceptPrivacyNoticeSchema.safeParse({ privacyNoticeVersion: "2020-01-01" }).success
		).toBe(false)
		expect(AcceptPrivacyNoticeSchema.safeParse({}).success).toBe(false)
	})
})
