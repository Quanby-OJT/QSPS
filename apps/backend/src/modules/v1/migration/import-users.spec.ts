import { classifyUserRecords, validateUser, withoutSecrets, type LiveIndex } from "./import-rules"

const noLive: LiveIndex = { legacyIds: new Set(), codes: new Set(), serviceNames: new Set() }
const client = (legacy_id: string, email: string, mobile = "") => ({
	raw: { legacy_id, name: `Client ${legacy_id}`, email, mobile },
})

describe("legacy client import rules (MIG-2)", () => {
	it("needs an email or a mobile number, and lowercases the email", () => {
		expect(validateUser({ legacy_id: "U1", name: "A" })).toEqual({
			ok: false,
			error: "A client needs an email or a mobile number",
		})
		expect(
			validateUser({
				legacy_id: "U1",
				name: "A",
				email: " Ana@Example.COM ",
				email_verified: "yes",
			})
		).toMatchObject({
			ok: true,
			value: { email: "ana@example.com", emailVerified: true, mobile: null },
		})
	})

	it("keeps email_verified only when there is an email", () => {
		expect(
			validateUser({ legacy_id: "U1", name: "A", mobile: "0917 123 4567", email_verified: "true" })
		).toMatchObject({ ok: true, value: { email: null, emailVerified: false } })
	})

	it("refuses a bad email, a short mobile and an impossible birth date", () => {
		expect(validateUser({ legacy_id: "U1", name: "A", email: "nope" }).ok).toBe(false)
		expect(validateUser({ legacy_id: "U1", name: "A", mobile: "12345" }).ok).toBe(false)
		expect(
			validateUser({ legacy_id: "U1", name: "A", email: "a@b.co", birth_date: "1990-02-30" }).ok
		).toBe(false)
	})

	it("never keeps password columns from the legacy record", () => {
		expect(
			withoutSecrets({ legacy_id: "U1", password_hash: "x", Password: "y", salt: "z", name: "A" })
		).toEqual({ legacy_id: "U1", name: "A" })
	})

	it("holds every row sharing an email for review instead of merging", () => {
		const rows = classifyUserRecords(
			[client("U1", "a@x.com"), client("U2", "A@x.com"), client("U3", "c@x.com")],
			noLive
		)
		expect(rows.map(row => row.status)).toEqual(["review", "review", "valid"])
		expect(rows[0]!.error).toBe("Same email as row 2")
		expect(rows[1]!.error).toBe("Same email as row 1")
	})

	it("holds rows whose email or mobile already belongs to a QSPS account", () => {
		const live: LiveIndex = {
			...noLive,
			emails: new Set(["a@x.com"]),
			mobileKeys: new Set(["9171234567"]),
		}
		const rows = classifyUserRecords(
			[client("U1", "a@x.com"), client("U2", "b@x.com", "+63 917 123 4567")],
			live
		)
		expect(rows.map(row => row.error)).toEqual([
			"Email belongs to an existing QSPS account",
			"Mobile number belongs to an existing QSPS account",
		])
	})

	it("leaves an already imported legacy_id valid so commit skips it", () => {
		const live: LiveIndex = { ...noLive, legacyIds: new Set(["U1"]), emails: new Set(["a@x.com"]) }
		expect(classifyUserRecords([client("U1", "a@x.com")], live)[0]!.status).toBe("valid")
	})
})
