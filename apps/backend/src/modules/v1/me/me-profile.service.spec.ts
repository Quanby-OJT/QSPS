import { users } from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"

import { MeProfileService } from "./me-profile.service"

// Backend Jest cannot load @repo/contracts' runtime exports; the helper is
// tested with the real implementation in @repo/contracts.
jest.mock("@repo/contracts", () => ({
	PRIVACY_NOTICE_VERSION: "2026-11-16",
	privacyConsentRequired: (accepted: string | null | undefined, current: string) =>
		!accepted || accepted < current,
}))

jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			public readonly options: { message: string }
		) {
			super(options.message)
		}
	},
}))

// `eq` returns a plain marker, so a test can see which row an update targets.
jest.mock("drizzle-orm", () => ({
	...jest.requireActual<object>("drizzle-orm"),
	eq: jest.fn((column: unknown, value: unknown) => ({ eq: [column, value] })),
}))

jest.mock("@/common/database/database.client", () => ({
	db: { select: jest.fn(), transaction: jest.fn() },
}))

/** The same object without the given keys. */
function omitKeys<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
	return Object.fromEntries(
		Object.entries(value).filter(([key]) => !keys.includes(key as K))
	) as Omit<T, K>
}

const NOW = new Date("2026-11-24T07:00:00.000Z")

const profileRow = {
	name: "Juan Dela Cruz",
	email: "juan@example.com",
	mobile: "09171234567",
	birthDate: "1990-02-01",
	nationality: "Filipino",
	gender: "Male",
	profileCompletedAt: NOW,
	privacyNoticeVersion: "2026-11-16" as string | null,
}

/** A query that resolves to `rows` however it is chained. */
function query(rows: unknown[]) {
	const chain: Record<string, unknown> = {
		from: () => chain,
		where: () => chain,
		for: () => Promise.resolve(rows),
		then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
			Promise.resolve(rows).then(resolve, reject),
	}
	return chain
}

describe("MeProfileService Privacy Notice consent (PRC-2b)", () => {
	let service: MeProfileService
	let audit: { record: jest.Mock }

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		service = new MeProfileService(audit as unknown as AuditService)
	})

	describe("getProfile: whether to ask at sign-in", () => {
		it.each([
			["no consent on record", null, true],
			["an older notice than the current one", "2026-01-01", true],
			["the current notice", "2026-11-16", false],
		])("with %s, asks: %s", async (_label, privacyNoticeVersion, required) => {
			jest
				.mocked(db.select)
				.mockReturnValueOnce(query([{ ...profileRow, privacyNoticeVersion }]) as never)
			const profile = await service.getProfile("user-1")
			expect(profile.privacyConsentRequired).toBe(required)
			expect(profile).not.toHaveProperty("privacyNoticeVersion")
		})

		it("never shows a placeholder as the email", async () => {
			jest
				.mocked(db.select)
				.mockReturnValueOnce(query([{ ...profileRow, email: "user-1@no-email.invalid" }]) as never)
			await expect(service.getProfile("user-1")).resolves.toMatchObject({ email: null })
		})
	})

	describe("acceptPrivacyNotice", () => {
		function mockTransaction(current: unknown[]) {
			const updates: unknown[] = []
			const tx = {
				select: jest.fn(() => query(current)),
				update: jest.fn((table: unknown) => ({
					set: (values: object) => {
						updates.push({ table, values })
						return {
							where: () => ({
								returning: () => Promise.resolve([{ ...profileRow, ...values }]),
							}),
						}
					},
				})),
			}
			jest.mocked(db.transaction).mockImplementation(callback => callback(tx as never) as never)
			return { tx, updates }
		}

		it("saves the current version and time, and audits the versions on tx", async () => {
			const { tx, updates } = mockTransaction([{ privacyNoticeVersion: "2026-01-01" }])

			const profile = await service.acceptPrivacyNotice(
				"user-1",
				{ privacyNoticeVersion: "2026-11-16" },
				NOW
			)

			expect(updates).toEqual([
				{
					table: users,
					values: { privacyNoticeVersion: "2026-11-16", privacyAcceptedAt: NOW, updatedAt: NOW },
				},
			])
			expect(audit.record).toHaveBeenCalledWith(
				{
					domain: "account",
					action: "privacy_notice.accept",
					actorId: "user-1",
					targetType: "user",
					targetId: "user-1",
					oldValue: { privacyNoticeVersion: "2026-01-01" },
					newValue: { privacyNoticeVersion: "2026-11-16" },
				},
				tx
			)
			expect(profile.privacyConsentRequired).toBe(false)
		})

		it("refuses a version that is not the current one", async () => {
			await expect(
				service.acceptPrivacyNotice("user-1", { privacyNoticeVersion: "2020-01-01" } as never)
			).rejects.toMatchObject({ code: "BAD_REQUEST" })
			expect(db.transaction).not.toHaveBeenCalled()
		})

		it("answers 404 for an account that does not exist", async () => {
			mockTransaction([])
			await expect(
				service.acceptPrivacyNotice("user-1", { privacyNoticeVersion: "2026-11-16" })
			).rejects.toMatchObject({ code: "NOT_FOUND" })
			expect(audit.record).not.toHaveBeenCalled()
		})
	})
})

describe("MeProfileService.updateProfile (AUTH-1, RON-295)", () => {
	let service: MeProfileService
	let audit: { record: jest.Mock }

	const savedDetails = {
		name: "Juan Dela Cruz",
		mobile: "09171234567",
		birthDate: "1990-02-01",
		nationality: "Filipino",
		gender: "Male",
	}

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		service = new MeProfileService(audit as unknown as AuditService)
	})

	/** A transaction whose locked row is `current`; records every `update(...).set(...)`. */
	function mockTransaction(current: unknown[]) {
		const updates: Array<{ table: unknown; values: Record<string, unknown> }> = []
		const where = jest.fn()
		const tx = {
			select: jest.fn(() => query(current)),
			update: jest.fn((table: unknown) => ({
				set: (values: Record<string, unknown>) => {
					updates.push({ table, values })
					return {
						where: (condition: unknown) => {
							where(condition)
							return {
								// Like `.returning(profileColumns)`: the profile, without mfaOtpChannel.
								returning: () => {
									const row = omitKeys(
										current[0] as Record<string, unknown>,
										"mfaOtpChannel",
										"accountType"
									)
									return Promise.resolve([{ ...row, ...values }])
								},
							}
						},
					}
				},
			})),
		}
		jest.mocked(db.transaction).mockImplementation(callback => callback(tx as never) as never)
		return { tx, updates, where }
	}

	const completeRow = { ...profileRow, mfaOtpChannel: "email", accountType: "client" }

	it("saves only the changed fields and audits them before and after", async () => {
		const { tx, updates } = mockTransaction([completeRow])

		const profile = await service.updateProfile("user-1", {
			...savedDetails,
			name: "Juana Dela Cruz",
			gender: "Non-binary",
		})

		expect(updates).toHaveLength(1)
		expect(updates[0]?.table).toBe(users)
		expect(updates[0]?.values).toEqual({
			name: "Juana Dela Cruz",
			gender: "Non-binary",
			updatedAt: expect.any(Date),
			profileCompletedAt: NOW,
		})
		expect(audit.record).toHaveBeenCalledTimes(1)
		expect(audit.record).toHaveBeenCalledWith(
			{
				domain: "users",
				action: "user.profile.update",
				actorId: "user-1",
				targetType: "user",
				targetId: "user-1",
				oldValue: { name: "Juan Dela Cruz", gender: "Male" },
				newValue: { name: "Juana Dela Cruz", gender: "Non-binary" },
			},
			tx
		)
		expect(profile).toMatchObject({ name: "Juana Dela Cruz", gender: "Non-binary" })
		expect(profile).not.toHaveProperty("mfaOtpChannel")
	})

	it("writes nothing, not even an audit entry, when nothing changed", async () => {
		const { updates } = mockTransaction([completeRow])

		const profile = await service.updateProfile("user-1", savedDetails)

		expect(updates).toEqual([])
		expect(audit.record).not.toHaveBeenCalled()
		expect(profile).toMatchObject({ name: "Juan Dela Cruz", isComplete: true })
		expect(profile).not.toHaveProperty("mfaOtpChannel")
	})

	it("keeps the saved mobile number when the save leaves it out", async () => {
		const { updates } = mockTransaction([completeRow])
		const details = omitKeys(savedDetails, "mobile")

		await service.updateProfile("user-1", { ...details, nationality: "Japanese" })

		expect(updates[0]?.values).not.toHaveProperty("mobile")
		expect(updates[0]?.values).not.toHaveProperty("mobileVerifiedAt")
		expect(audit.record.mock.calls[0]?.[0]).toMatchObject({
			oldValue: { nationality: "Filipino" },
			newValue: { nationality: "Japanese" },
		})
	})

	it("never changes the email, role, status or id, even if they reach the service", async () => {
		const { updates } = mockTransaction([completeRow])

		await service.updateProfile("user-1", {
			...savedDetails,
			birthDate: "1991-03-04",
			email: "attacker@example.com",
			id: "user-2",
			accountType: "staff",
			disabledAt: null,
			profileCompletedAt: null,
		} as never)

		expect(Object.keys(updates[0]?.values ?? {}).sort()).toEqual([
			"birthDate",
			"profileCompletedAt",
			"updatedAt",
		])
		expect(updates[0]?.values.profileCompletedAt).toBe(NOW)
		const event = audit.record.mock.calls[0]?.[0] as { oldValue: object; newValue: object }
		expect(Object.keys(event.newValue)).toEqual(["birthDate"])
		expect(Object.keys(event.oldValue)).toEqual(["birthDate"])
	})

	it("updates only the signed-in user's row", async () => {
		const { where } = mockTransaction([completeRow])

		await service.updateProfile("user-1", { ...savedDetails, name: "Juana Dela Cruz" })

		expect(where).toHaveBeenCalledTimes(1)
		expect(where).toHaveBeenCalledWith({ eq: [users.id, "user-1"] })
	})

	it("records the first save as completing the profile, from empty values", async () => {
		const { updates } = mockTransaction([
			{
				...completeRow,
				mobile: null,
				birthDate: null,
				nationality: null,
				gender: null,
				profileCompletedAt: null,
			},
		])

		await service.updateProfile("user-1", savedDetails)

		expect(updates[0]?.values.profileCompletedAt).toEqual(expect.any(Date))
		expect(audit.record.mock.calls[0]?.[0]).toMatchObject({
			domain: "users",
			action: "user.profile.complete",
			oldValue: { mobile: null, birthDate: null, nationality: null, gender: null },
			newValue: {
				mobile: "09171234567",
				birthDate: "1990-02-01",
				nationality: "Filipino",
				gender: "Male",
			},
		})
	})

	it("needs a mobile number to complete the profile", async () => {
		const { updates } = mockTransaction([
			{ ...completeRow, mobile: null, profileCompletedAt: null },
		])
		const details = omitKeys(savedDetails, "mobile")

		await expect(service.updateProfile("user-1", details)).rejects.toMatchObject({
			code: "BAD_REQUEST",
		})
		expect(updates).toEqual([])
		expect(audit.record).not.toHaveBeenCalled()
	})

	it("lets a staff account save its details without a mobile number", async () => {
		const { updates } = mockTransaction([
			{ ...completeRow, accountType: "staff", mobile: null, profileCompletedAt: null },
		])
		const details = omitKeys(savedDetails, "mobile")

		await service.updateProfile("user-1", { ...details, name: "Maria Santos" })

		expect(updates[0]?.values).not.toHaveProperty("mobile")
		expect(audit.record).toHaveBeenCalledTimes(1)
	})

	it("turns verification and SMS off when the number changes", async () => {
		const { updates } = mockTransaction([completeRow])

		await service.updateProfile("user-1", { ...savedDetails, mobile: "09181234567" })

		expect(updates[0]?.values).toMatchObject({
			mobile: "09181234567",
			mobileVerifiedAt: null,
			smsNotificationsEnabled: false,
		})
	})

	it("refuses to change the number while sign-in codes go by SMS", async () => {
		const { updates } = mockTransaction([{ ...completeRow, mfaOtpChannel: "sms" }])

		await expect(
			service.updateProfile("user-1", { ...savedDetails, mobile: "09181234567" })
		).rejects.toMatchObject({ code: "CONFLICT" })
		expect(updates).toEqual([])
		expect(audit.record).not.toHaveBeenCalled()
	})

	it("answers 404 for an account that does not exist", async () => {
		mockTransaction([])
		await expect(service.updateProfile("user-1", savedDetails)).rejects.toMatchObject({
			code: "NOT_FOUND",
		})
		expect(audit.record).not.toHaveBeenCalled()
	})
})
