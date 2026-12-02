import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { RbacService } from "@/common/rbac/rbac.service"

import type { PaymentService } from "../payments/payments.service"
import type { WalkInService } from "../walk-in/walk-in.service"
import type { ProcessingService } from "./processing.service"
import { SyncService } from "./sync.service"

jest.mock("@repo/contracts", () => ({
	CreateWalkInBookingSchema: { parse: jest.fn(value => value) },
	CreateWalkInClientSchema: { nullable: () => ({ parse: jest.fn(value => value) }) },
	CollectOnsiteSchema: { parse: jest.fn(value => value) },
	RecordAssessmentSchema: { parse: jest.fn(value => value) },
}))

jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	},
}))

jest.mock("@/common/database/database.client", () => ({
	db: { select: jest.fn(), transaction: jest.fn() },
}))

jest.mock("@/common/rbac/rbac.service", () => ({ RbacService: jest.fn() }))
jest.mock("./processing.service", () => ({ ProcessingService: jest.fn() }))
jest.mock("../walk-in/walk-in.service", () => ({ WalkInService: jest.fn() }))

function query(rows: unknown[]) {
	const chain: Record<string, unknown> = {
		from: () => chain,
		innerJoin: () => chain,
		where: () => chain,
		orderBy: () => chain,
		limit: () => Promise.resolve(rows),
		then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
			Promise.resolve(rows).then(resolve, reject),
	}
	return chain
}

const operation = {
	clientOpId: "11111111-1111-4111-8111-111111111111",
	staffId: "officer-1",
	kind: "assessment" as const,
	payload: { bookingItemId: 44, outcome: "returned" },
	capturedAt: new Date("2026-12-01T01:00:00.000Z"),
	dependsOn: [],
	status: "applied" as const,
	conflictReason: null,
	result: { bookingItemId: 44, status: "returned" },
}

describe("SyncService (OFF-2)", () => {
	let sync: SyncService
	let audit: { record: jest.Mock }
	let rbac: { hasPermission: jest.Mock }
	let payment: { collectOfflineOnsite: jest.Mock }
	let processing: { item: jest.Mock; open: jest.Mock; assess: jest.Mock }
	let walkIn: { createOrMatchOfflineClient: jest.Mock; createBooking: jest.Mock }
	let tx: {
		transaction: jest.Mock
		execute: jest.Mock
		select: jest.Mock
		insert: jest.Mock
		update: jest.Mock
	}

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		rbac = { hasPermission: jest.fn().mockResolvedValue(true) }
		payment = { collectOfflineOnsite: jest.fn() }
		processing = { item: jest.fn(), open: jest.fn(), assess: jest.fn() }
		walkIn = { createOrMatchOfflineClient: jest.fn(), createBooking: jest.fn() }
		tx = {
			transaction: jest.fn((callback: (executor: unknown) => unknown) =>
				Promise.resolve(callback(tx as never))
			),
			execute: jest.fn(),
			select: jest.fn(),
			insert: jest.fn(() => ({
				values: () => ({
					returning: () => Promise.resolve([]),
					onConflictDoUpdate: () => Promise.resolve(),
				}),
			})),
			update: jest.fn(),
		}
		jest.mocked(db.transaction).mockImplementation(callback => callback(tx as never) as never)
		sync = new SyncService(
			processing as unknown as ProcessingService,
			walkIn as unknown as WalkInService,
			audit as unknown as AuditService,
			rbac as unknown as RbacService,
			payment as unknown as PaymentService
		)
	})

	it("returns the stored result for a duplicate operation without applying it again", async () => {
		tx.select.mockReturnValue(query([operation]))
		jest.mocked(db.select).mockReturnValue(query([]) as never)

		await expect(
			sync.submit(
				{
					clientOpId: operation.clientOpId,
					capturedAt: operation.capturedAt.toISOString(),
					dependsOn: [],
					kind: "assessment",
					payload: operation.payload,
				},
				"officer-1"
			)
		).resolves.toMatchObject({ status: "applied", result: operation.result })
		expect(processing.assess).not.toHaveBeenCalled()
		expect(walkIn.createBooking).not.toHaveBeenCalled()
		expect(audit.record).not.toHaveBeenCalled()
	})

	it("requires an authenticated staff identity", async () => {
		await expect(
			sync.submit(
				{
					clientOpId: operation.clientOpId,
					capturedAt: operation.capturedAt.toISOString(),
					dependsOn: [],
					kind: "assessment",
					payload: operation.payload,
				},
				null
			)
		).rejects.toMatchObject({ code: "UNAUTHORIZED" })
	})

	it("audits conflict discard with old and new status and the staff reason", async () => {
		const conflicted = { ...operation, status: "conflict" as const, conflictReason: "Slot full" }
		jest.mocked(db.select).mockReturnValue(query([conflicted]) as never)
		const discarded = { ...conflicted, status: "discarded" as const, conflictReason: null }
		tx.update.mockReturnValue({
			set: () => ({ where: () => ({ returning: () => Promise.resolve([discarded]) }) }),
		})

		await expect(
			sync.resolve(
				{
					clientOpId: operation.clientOpId,
					action: "discard",
					reason: "Client chose not to continue",
				},
				"officer-1"
			)
		).resolves.toMatchObject({ status: "discarded" })

		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "sync.operation.discard",
				oldValue: { status: "conflict" },
				newValue: { status: "discarded", kind: "assessment" },
				reason: "Client chose not to continue",
			}),
			tx
		)
	})

	it("records an operation as a conflict when its replay-time permission was removed", async () => {
		const received = {
			...operation,
			kind: "walk-in" as const,
			status: "received" as const,
			result: null,
		}
		const conflict = {
			...received,
			status: "conflict" as const,
			conflictReason: "Permission bookings.walk-in:create is no longer available",
		}
		tx.select.mockReturnValueOnce(query([])).mockReturnValueOnce(query([received]))
		tx.insert.mockReturnValue({
			values: () => ({
				returning: () => Promise.resolve([received]),
				onConflictDoUpdate: () => Promise.resolve(),
			}),
		})
		tx.update.mockReturnValue({
			set: () => ({ where: () => ({ returning: () => Promise.resolve([conflict]) }) }),
		})
		rbac.hasPermission.mockResolvedValue(false)

		await expect(
			sync.submit(
				{
					clientOpId: operation.clientOpId,
					capturedAt: operation.capturedAt.toISOString(),
					dependsOn: [],
					kind: "walk-in",
					payload: {},
				},
				"officer-1"
			)
		).resolves.toMatchObject({
			status: "conflict",
			conflictReason: expect.stringContaining("Permission"),
		})
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "sync.operation.conflict",
				oldValue: { status: "received" },
				newValue: { status: "conflict", kind: "walk-in" },
			}),
			tx
		)
	})

	it("stores a business-rule refusal as an audited conflict", async () => {
		const payload = {
			newClient: null,
			existingClientId: "client-1",
			booking: { scheduleSlotId: 99, acceptedPolicyDocumentIds: [] },
		}
		const received = {
			...operation,
			kind: "walk-in" as const,
			payload,
			status: "received" as const,
			result: null,
		}
		const conflict = {
			...received,
			status: "conflict" as const,
			conflictReason: "The selected slot is full",
		}
		const applyTx = { savepoint: true }
		tx.transaction.mockImplementationOnce(callback => Promise.resolve(callback(applyTx)))
		tx.select.mockReturnValueOnce(query([])).mockReturnValueOnce(query([received]))
		tx.insert.mockReturnValue({
			values: () => ({
				returning: () => Promise.resolve([received]),
				onConflictDoUpdate: () => Promise.resolve(),
			}),
		})
		tx.update.mockReturnValue({
			set: () => ({ where: () => ({ returning: () => Promise.resolve([conflict]) }) }),
		})
		walkIn.createBooking.mockRejectedValue(
			new (jest.requireMock("@orpc/server").ORPCError)("CONFLICT", {
				message: "The selected slot is full",
			})
		)

		const result = await sync.submit(
			{
				clientOpId: operation.clientOpId,
				capturedAt: operation.capturedAt.toISOString(),
				dependsOn: [],
				kind: "walk-in",
				payload,
			},
			"officer-1"
		)
		expect(result).toMatchObject({
			status: "conflict",
			conflictReason: "The selected slot is full",
		})
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "sync.operation.conflict",
				oldValue: { status: "received" },
				newValue: { status: "conflict", kind: "walk-in" },
				reason: "The selected slot is full",
			}),
			tx
		)
		expect(walkIn.createBooking).toHaveBeenCalledWith(
			expect.any(Object),
			"officer-1",
			expect.any(Object),
			undefined,
			applyTx
		)
	})

	it("replays a held dependent operation once its parent has applied", async () => {
		const parentId = "22222222-2222-4222-8222-222222222222"
		const held = {
			...operation,
			status: "held" as const,
			conflictReason: "Waiting for dependent offline operations",
			dependsOn: [parentId],
			result: null,
		}
		const applied = {
			...held,
			status: "applied" as const,
			conflictReason: null,
			result: { ok: true },
		}
		tx.select
			.mockReturnValueOnce(query([held]))
			.mockReturnValueOnce(query([held]))
			.mockReturnValueOnce(
				query([{ clientOpId: parentId, staffId: "officer-1", status: "applied" }])
			)
		tx.update.mockReturnValue({
			set: () => ({ where: () => ({ returning: () => Promise.resolve([applied]) }) }),
		})
		processing.item.mockResolvedValue({ status: "in_assessment" })
		processing.assess.mockResolvedValue({ ok: true })
		jest.mocked(db.select).mockReturnValue(query([]) as never)

		await expect(
			sync.submit(
				{
					clientOpId: held.clientOpId,
					capturedAt: held.capturedAt.toISOString(),
					dependsOn: [parentId],
					kind: "assessment",
					payload: held.payload,
				},
				"officer-1"
			)
		).resolves.toMatchObject({ status: "applied", result: { ok: true } })
		expect(processing.assess).toHaveBeenCalledTimes(1)
		expect(processing.assess).toHaveBeenCalledWith(
			expect.objectContaining({ bookingItemId: 44, outcome: "returned" }),
			"officer-1",
			expect.any(Object),
			tx
		)
	})

	it("replays an onsite payment through the PaymentService under current permission and audits the result", async () => {
		const paymentInput = {
			bookingId: 31,
			tenderType: "cash" as const,
			amountDueCentavos: 150000,
			amountReceivedCentavos: 160000,
		}
		const received = {
			clientOpId: "33333333-3333-4333-8333-333333333333",
			capturedAt: new Date("2026-12-01T01:00:00.000Z"),
			dependsOn: [],
			cashierSessionId: 71,
			kind: "onsite-payment" as const,
			payload: paymentInput,
			staffId: "cashier-1",
			status: "received" as const,
			conflictReason: null,
			result: null,
		}
		const result = {
			paymentId: 91,
			provisionalNumber: received.clientOpId,
			receiptNumber: "QSPS-R-261201-000091",
			amountCentavos: 150000,
			changeCentavos: 10000,
			bookingStatus: "paid",
			needsReview: false,
			reviewResolved: false,
			conflictReason: null,
		}
		const applied = { ...received, status: "applied" as const, result }

		tx.select
			.mockReturnValueOnce(query([]))
			.mockReturnValueOnce(query([received]))
			.mockReturnValueOnce(query([{ id: 71, cashierId: "cashier-1" }]))
			.mockReturnValueOnce(query([{ locationId: 5, serviceCategoryId: 3 }]))
		tx.insert.mockReturnValue({
			values: () => ({
				returning: () => Promise.resolve([received]),
				onConflictDoUpdate: () => Promise.resolve(),
			}),
		})
		tx.transaction.mockImplementation(callback => Promise.resolve(callback(tx as never)))
		tx.update.mockReturnValue({
			set: () => ({ where: () => ({ returning: () => Promise.resolve([applied]) }) }),
		})
		jest.mocked(db.select).mockReturnValueOnce(query([]) as never)
		payment.collectOfflineOnsite.mockResolvedValue(result)

		await expect(
			sync.submit(
				{
					clientOpId: received.clientOpId,
					capturedAt: received.capturedAt.toISOString(),
					dependsOn: [],
					cashierSessionId: 71,
					kind: "onsite-payment",
					payload: paymentInput,
				},
				"cashier-1"
			)
		).resolves.toMatchObject({ status: "applied", result })

		expect(rbac.hasPermission).toHaveBeenCalledWith("cashier-1", "payments.onsite:collect")
		expect(payment.collectOfflineOnsite).toHaveBeenCalledWith(
			paymentInput,
			"cashier-1",
			received.clientOpId,
			tx
		)
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "sync.operation.apply",
				newValue: { status: "applied", kind: "onsite-payment" },
			}),
			tx
		)
	})

	it("returns the stored onsite-payment result when the same client operation is replayed", async () => {
		const result = { paymentId: 91, receiptNumber: "QSPS-R-261201-000091" }
		const applied = {
			...operation,
			staffId: "cashier-1",
			cashierSessionId: 71,
			kind: "onsite-payment" as const,
			payload: { bookingId: 31 },
			result,
		}
		tx.select.mockReturnValueOnce(query([applied]))
		jest.mocked(db.select).mockReturnValueOnce(query([]) as never)

		await expect(
			sync.submit(
				{
					clientOpId: applied.clientOpId,
					capturedAt: applied.capturedAt.toISOString(),
					dependsOn: [],
					cashierSessionId: 71,
					kind: "onsite-payment",
					payload: applied.payload,
				},
				"cashier-1"
			)
		).resolves.toMatchObject({ status: "applied", result })
		expect(payment.collectOfflineOnsite).not.toHaveBeenCalled()
		expect(audit.record).not.toHaveBeenCalled()
	})

	it("records an onsite payment conflict when collection permission is revoked before replay", async () => {
		const received = {
			...operation,
			staffId: "cashier-1",
			cashierSessionId: 71,
			kind: "onsite-payment" as const,
			status: "received" as const,
			result: null,
		}
		const conflict = {
			...received,
			status: "conflict" as const,
			conflictReason: "Permission payments.onsite:collect is no longer available",
		}
		tx.select.mockReturnValueOnce(query([])).mockReturnValueOnce(query([received]))
		tx.insert.mockReturnValue({
			values: () => ({
				returning: () => Promise.resolve([received]),
				onConflictDoUpdate: () => Promise.resolve(),
			}),
		})
		tx.update.mockReturnValue({
			set: () => ({ where: () => ({ returning: () => Promise.resolve([conflict]) }) }),
		})
		rbac.hasPermission.mockResolvedValue(false)

		await expect(
			sync.submit(
				{
					clientOpId: received.clientOpId,
					capturedAt: received.capturedAt.toISOString(),
					dependsOn: [],
					cashierSessionId: 71,
					kind: "onsite-payment",
					payload: received.payload,
				},
				"cashier-1"
			)
		).resolves.toMatchObject({
			status: "conflict",
			conflictReason: expect.stringContaining("payments.onsite:collect"),
		})
		expect(payment.collectOfflineOnsite).not.toHaveBeenCalled()
		expect(audit.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "sync.operation.conflict",
				newValue: { status: "conflict", kind: "onsite-payment" },
			}),
			tx
		)
	})
})
