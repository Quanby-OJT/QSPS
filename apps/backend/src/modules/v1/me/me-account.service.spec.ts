import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"

import { MeAccountService } from "./me-account.service"

// Backend Jest cannot load @repo/contracts' runtime exports (see me-profile.service.spec.ts).
jest.mock("@repo/contracts", () => ({
	PRIVACY_NOTICE_VERSION: "2026-11-16",
	privacyConsentRequired: () => false,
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

jest.mock("@/common/database/database.client", () => ({
	db: { select: jest.fn(), transaction: jest.fn() },
}))

/** A query that resolves to `rows` however it is chained. */
function query(rows: unknown[]) {
	const chain: Record<string, unknown> = {
		from: () => chain,
		innerJoin: () => chain,
		where: () => chain,
		limit: () => Promise.resolve(rows),
		then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
			Promise.resolve(rows).then(resolve, reject),
	}
	return chain
}

/** A transaction whose selects answer in order: the account, an active booking, an open refund. */
function mockTransaction(selects: unknown[][]) {
	const pending = [...selects]
	const updates: Array<Record<string, unknown>> = []
	const tx = {
		select: jest.fn(() => query(pending.shift() ?? [])),
		update: jest.fn(() => ({
			set: (values: Record<string, unknown>) => {
				updates.push(values)
				return { where: () => Promise.resolve() }
			},
		})),
		delete: jest.fn(() => ({ where: () => Promise.resolve() })),
	}
	jest.mocked(db.transaction).mockImplementation(callback => callback(tx as never) as never)
	return { tx, updates }
}

describe("MeAccountService.deleteOwnAccount audit (AUTH-5, RON-295)", () => {
	let service: MeAccountService
	let audit: { record: jest.Mock }

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		service = new MeAccountService(audit as unknown as AuditService)
	})

	it("records the deletion in the audit log, with the user as actor and target, on tx", async () => {
		const { tx, updates } = mockTransaction([[{ id: "user-1", accountType: "client" }], [], []])

		await expect(service.deleteOwnAccount("user-1")).resolves.toEqual({ deleted: true })

		expect(updates).toHaveLength(1)
		expect(audit.record).toHaveBeenCalledTimes(1)
		expect(audit.record).toHaveBeenCalledWith(
			{
				domain: "account",
				action: "account.deleted",
				actorId: "user-1",
				targetType: "user",
				targetId: "user-1",
				oldValue: { status: "active" },
				newValue: { status: "deleted" },
			},
			tx
		)
	})

	it("writes no audit entry when the deletion is refused", async () => {
		mockTransaction([[{ id: "user-1", accountType: "client" }], [{ id: "booking-1" }]])

		await expect(service.deleteOwnAccount("user-1")).rejects.toMatchObject({ code: "CONFLICT" })
		expect(audit.record).not.toHaveBeenCalled()
	})
})
