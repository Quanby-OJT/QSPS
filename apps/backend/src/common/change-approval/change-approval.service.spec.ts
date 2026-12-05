import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { NotificationService } from "@/common/notifications/notification.service"
import type { PolicyService } from "@/common/policy/policy.service"

import { ChangeApprovalService } from "./change-approval.service"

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

// @repo/contracts' index loads every oRPC contract, and @orpc/contract is
// ESM-only, which Jest cannot load. The service needs only these values.
jest.mock("@repo/contracts", () => ({
	ADMIN_ROLE: "Super Admin",
	...jest.requireActual(
		"../../../../../packages/contracts/src/modules/v1/change-requests/change-requests.schema"
	),
}))

jest.mock("@/common/database/database.client", () => ({
	db: { select: jest.fn(), selectDistinct: jest.fn(), transaction: jest.fn() },
}))

jest.mock("@/common/notifications/notification.service", () => ({
	NotificationService: { enqueueForStaff: jest.fn().mockResolvedValue(undefined) },
}))

jest.mock("@/common/policy/policy.service", () => ({ PolicyService: jest.fn() }))

const NOW = new Date("2026-12-02T03:00:00.000Z")

function requestRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 5,
		type: "service_fee",
		targetId: "42",
		targetLabel: "Yellow fever vaccination (YF-VAX)",
		payload: { serviceId: 42, feeCentavos: 15000 },
		oldValue: { feeCentavos: 12500 },
		newValue: { feeCentavos: 15000 },
		status: "pending",
		requestedBy: "sysadmin-1",
		decidedBy: null,
		decidedAt: null,
		rejectionReason: null,
		createdAt: NOW,
		updatedAt: NOW,
		...overrides,
	}
}

/** A query that resolves to `rows` however it is chained. */
function query(rows: unknown[]) {
	const chain: Record<string, unknown> = {}
	for (const step of ["from", "where", "leftJoin", "innerJoin", "orderBy", "limit", "for"]) {
		chain[step] = () => chain
	}
	chain.then = (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
		Promise.resolve(rows).then(resolve, reject)
	return chain
}

/**
 * Each select (on the pool or in the transaction) resolves to the next entry.
 * Inserts and updates are recorded; `transaction` runs the callback with the
 * same handle.
 */
function fakeDatabase(selects: unknown[][], approvers: string[] = []) {
	const queue = [...selects]
	const inserts: Record<string, unknown>[] = []
	const updates: Record<string, unknown>[] = []
	const select = () => query(queue.shift() ?? [])
	const handle = {
		select,
		selectDistinct: () => query(approvers.map(id => ({ id }))),
		insert: () => ({
			values: (values: Record<string, unknown>) => {
				inserts.push(values)
				return { returning: () => Promise.resolve([{ id: 5 }]) }
			},
		}),
		update: () => ({
			set: (values: Record<string, unknown>) => {
				updates.push(values)
				return { where: () => Promise.resolve() }
			},
		}),
	}
	const mocked = db as unknown as Record<"select" | "selectDistinct" | "transaction", jest.Mock>
	mocked.select.mockImplementation(select)
	mocked.selectDistinct.mockImplementation(handle.selectDistinct)
	mocked.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(handle))
	return { inserts, updates, handle }
}

describe("ChangeApprovalService", () => {
	let audit: { record: jest.Mock }
	let policy: {
		changeApprovalRequired: jest.Mock
		setChangeApprovalRequired: jest.Mock
		writeChangeApprovalRequired: jest.Mock
		invalidate: jest.Mock
	}
	let service: ChangeApprovalService
	const enqueue = jest.mocked(NotificationService.enqueueForStaff)

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		policy = {
			changeApprovalRequired: jest.fn().mockResolvedValue({
				service_fee: true,
				policy_value: true,
				role_permissions: true,
				payment_channel: true,
			}),
			setChangeApprovalRequired: jest.fn().mockResolvedValue(undefined),
			writeChangeApprovalRequired: jest.fn().mockResolvedValue(undefined),
			invalidate: jest.fn().mockResolvedValue(undefined),
		}
		service = new ChangeApprovalService(
			audit as unknown as AuditService,
			policy as unknown as PolicyService
		)
	})

	const change = {
		targetId: "42",
		targetLabel: "Yellow fever vaccination (YF-VAX)",
		payload: { serviceId: 42, feeCentavos: 15000 },
		oldValue: { feeCentavos: 12500 },
		newValue: { feeCentavos: 15000 },
	}

	describe("submit", () => {
		it("stores the change as pending, audits old and new values, and notifies every other approver", async () => {
			const database = fakeDatabase([[]], ["super-1", "super-2"])

			await expect(service.submit("service_fee", change, "sysadmin-1")).resolves.toBe(5)

			expect(database.inserts[0]).toMatchObject({
				type: "service_fee",
				targetId: "42",
				requestedBy: "sysadmin-1",
				oldValue: { feeCentavos: 12500 },
				newValue: { feeCentavos: 15000 },
			})
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "change_request.submit",
					actorId: "sysadmin-1",
					targetId: "5",
					oldValue: expect.objectContaining({ feeCentavos: 12500 }),
					newValue: expect.objectContaining({ feeCentavos: 15000 }),
				}),
				database.handle
			)
			expect(enqueue).toHaveBeenCalledWith(database.handle, "super-1", "change_request_pending", 5)
			expect(enqueue).toHaveBeenCalledWith(database.handle, "super-2", "change_request_pending", 5)
		})

		it("does not notify the requester when they can approve too", async () => {
			fakeDatabase([[]], ["super-1", "super-2"])

			await service.submit("service_fee", change, "super-1")

			expect(enqueue).toHaveBeenCalledTimes(1)
			expect(enqueue).toHaveBeenCalledWith(
				expect.anything(),
				"super-2",
				"change_request_pending",
				5
			)
		})

		it("returns null and stores nothing when approval is off for the type", async () => {
			policy.changeApprovalRequired.mockResolvedValue({
				service_fee: false,
				policy_value: true,
				role_permissions: true,
				payment_channel: true,
			})
			const database = fakeDatabase([])

			await expect(service.submit("service_fee", change, "sysadmin-1")).resolves.toBeNull()
			expect(database.inserts).toHaveLength(0)
			expect(audit.record).not.toHaveBeenCalled()
		})

		it("refuses a second change to the same record while one is pending", async () => {
			const database = fakeDatabase([[{ id: 3 }]])

			await expect(service.submit("service_fee", change, "sysadmin-1")).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining("#3"),
			})
			expect(database.inserts).toHaveLength(0)
		})
	})

	describe("approve", () => {
		it("applies the change through its owner, marks it approved, audits both, and notifies the requester", async () => {
			const afterCommit = jest.fn().mockResolvedValue(undefined)
			const applier = jest.fn().mockResolvedValue(afterCommit)
			service.register("service_fee", applier)
			const database = fakeDatabase([
				[requestRow()], // locked
				[
					{
						request: requestRow({ status: "approved", decidedBy: "super-1", decidedAt: NOW }),
						requestedByEmail: "sysadmin@qsps.local",
						decidedByEmail: "super@qsps.local",
					},
				], // read back
			])

			await expect(service.approve(5, "super-1")).resolves.toMatchObject({
				id: 5,
				status: "approved",
				decidedByEmail: "super@qsps.local",
			})

			expect(applier).toHaveBeenCalledWith(
				{ serviceId: 42, feeCentavos: 15000 },
				database.handle,
				"super-1"
			)
			expect(database.updates[0]).toMatchObject({ status: "approved", decidedBy: "super-1" })
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "change_request.approve",
					actorId: "super-1",
					oldValue: expect.objectContaining({ feeCentavos: 12500 }),
					newValue: expect.objectContaining({ feeCentavos: 15000 }),
				}),
				database.handle
			)
			expect(enqueue).toHaveBeenCalledWith(
				database.handle,
				"sysadmin-1",
				"change_request_approved",
				5
			)
			expect(afterCommit).toHaveBeenCalled()
		})

		it("refuses the requester approving their own change with 403, audited as denied, and applies nothing", async () => {
			const applier = jest.fn()
			service.register("service_fee", applier)
			const database = fakeDatabase([[requestRow({ requestedBy: "super-1" })]])

			await expect(service.approve(5, "super-1")).rejects.toMatchObject({ code: "FORBIDDEN" })

			expect(applier).not.toHaveBeenCalled()
			expect(database.updates).toHaveLength(0)
			expect(audit.record).toHaveBeenCalledWith({
				domain: "settings",
				action: "change_request.approve",
				outcome: "denied",
				actorId: "super-1",
				targetType: "change_request",
				targetId: "5",
				reason: "own_request",
			})
		})

		it("refuses a request that was already decided", async () => {
			service.register("service_fee", jest.fn())
			fakeDatabase([[requestRow({ status: "rejected", decidedBy: "super-2", decidedAt: NOW })]])

			await expect(service.approve(5, "super-1")).rejects.toMatchObject({ code: "CONFLICT" })
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({ outcome: "denied", reason: "already_rejected" })
			)
		})

		it("leaves the request pending when the owner refuses to apply it", async () => {
			service.register(
				"service_fee",
				jest
					.fn()
					.mockRejectedValue(Object.assign(new Error("Service not found"), { code: "NOT_FOUND" }))
			)
			const database = fakeDatabase([[requestRow()]])

			await expect(service.approve(5, "super-1")).rejects.toThrow("Service not found")
			expect(database.updates).toHaveLength(0)
		})
	})

	describe("reject", () => {
		it("applies nothing, records the reason, and notifies the requester", async () => {
			const applier = jest.fn()
			service.register("service_fee", applier)
			const database = fakeDatabase([
				[requestRow()],
				[
					{
						request: requestRow({
							status: "rejected",
							decidedBy: "super-1",
							decidedAt: NOW,
							rejectionReason: "Fee not approved by BOQ",
						}),
						requestedByEmail: "sysadmin@qsps.local",
						decidedByEmail: "super@qsps.local",
					},
				],
			])

			await expect(service.reject(5, "super-1", "Fee not approved by BOQ")).resolves.toMatchObject({
				status: "rejected",
				rejectionReason: "Fee not approved by BOQ",
			})

			expect(applier).not.toHaveBeenCalled()
			expect(database.updates[0]).toMatchObject({
				status: "rejected",
				rejectionReason: "Fee not approved by BOQ",
			})
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "change_request.reject",
					reason: "Fee not approved by BOQ",
				}),
				database.handle
			)
			expect(enqueue).toHaveBeenCalledWith(
				database.handle,
				"sysadmin-1",
				"change_request_rejected",
				5
			)
		})
	})

	describe("settings", () => {
		it("lists every type with its label, whether it needs approval, and any waiting switch-off", async () => {
			fakeDatabase([[{ id: 9, targetId: "policy_value" }]])

			await expect(service.settings()).resolves.toEqual([
				{
					type: "service_fee",
					label: "Service fees",
					required: true,
					pendingChangeRequestId: null,
				},
				{
					type: "policy_value",
					label: "Policy values",
					required: true,
					pendingChangeRequestId: 9,
				},
				{
					type: "role_permissions",
					label: "Roles and permissions",
					required: true,
					pendingChangeRequestId: null,
				},
				{
					type: "payment_channel",
					label: "Payment channels and convenience fees",
					required: true,
					pendingChangeRequestId: null,
				},
			])
		})
	})

	// RON-253 (TOR R209, R047): switching approval off is itself held.
	describe("setSetting", () => {
		it("holds switching approval off as a pending change request instead of applying it", async () => {
			const database = fakeDatabase([[], []], ["super-1", "super-2"])

			await service.setSetting("policy_value", false, "super-1")

			expect(policy.setChangeApprovalRequired).not.toHaveBeenCalled()
			expect(policy.writeChangeApprovalRequired).not.toHaveBeenCalled()
			expect(database.inserts[0]).toMatchObject({
				type: "approval_setting",
				targetId: "policy_value",
				targetLabel: "Policy values",
				payload: { type: "policy_value", required: false },
				oldValue: { required: true },
				newValue: { required: false },
				requestedBy: "super-1",
			})
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({ action: "change_request.submit", actorId: "super-1" }),
				database.handle
			)
			expect(enqueue).toHaveBeenCalledWith(database.handle, "super-2", "change_request_pending", 5)
		})

		it("holds the switch-off even when nothing else can be approved (it is never switchable)", async () => {
			const database = fakeDatabase([[], []])

			await expect(
				service.submit(
					"approval_setting",
					{
						targetId: "service_fee",
						targetLabel: "Service fees",
						payload: { type: "service_fee", required: false },
						oldValue: { required: true },
						newValue: { required: false },
					},
					"super-1"
				)
			).resolves.toBe(5)
			expect(database.inserts).toHaveLength(1)
		})

		it("refuses a second switch-off request for the same type while one waits", async () => {
			const database = fakeDatabase([[{ id: 3 }]])

			await expect(service.setSetting("policy_value", false, "super-1")).rejects.toMatchObject({
				code: "CONFLICT",
			})
			expect(database.inserts).toHaveLength(0)
		})

		it("does nothing when approval is already off for the type", async () => {
			policy.changeApprovalRequired.mockResolvedValue({
				service_fee: true,
				policy_value: false,
				role_permissions: true,
				payment_channel: true,
			})
			const database = fakeDatabase([[]])

			await service.setSetting("policy_value", false, "super-1")

			expect(database.inserts).toHaveLength(0)
			expect(policy.setChangeApprovalRequired).not.toHaveBeenCalled()
		})

		it("re-enables approval at once: the safer direction needs no second approver", async () => {
			const database = fakeDatabase([[]])

			await service.setSetting("policy_value", true, "super-1")

			expect(policy.setChangeApprovalRequired).toHaveBeenCalledWith("policy_value", true, "super-1")
			expect(database.inserts).toHaveLength(0)
		})

		it("applies the switch-off only when another approver approves it, in the same transaction", async () => {
			const switchOff = requestRow({
				type: "approval_setting",
				targetId: "policy_value",
				targetLabel: "Policy values",
				payload: { type: "policy_value", required: false },
				oldValue: { required: true },
				newValue: { required: false },
				requestedBy: "super-1",
			})
			const database = fakeDatabase([
				[switchOff],
				[
					{
						request: { ...switchOff, status: "approved", decidedBy: "super-2", decidedAt: NOW },
						requestedByEmail: "admin@qsps.local",
						decidedByEmail: "admin2@qsps.local",
					},
				],
			])

			await expect(service.approve(5, "super-2")).resolves.toMatchObject({
				type: "approval_setting",
				status: "approved",
			})

			expect(policy.writeChangeApprovalRequired).toHaveBeenCalledWith(
				"policy_value",
				false,
				"super-2",
				database.handle
			)
			expect(policy.invalidate).toHaveBeenCalled()
		})

		it("refuses the requester approving their own switch-off, and leaves approval on", async () => {
			fakeDatabase([
				[
					requestRow({
						type: "approval_setting",
						targetId: "policy_value",
						payload: { type: "policy_value", required: false },
						requestedBy: "super-1",
					}),
				],
			])

			await expect(service.approve(5, "super-1")).rejects.toMatchObject({ code: "FORBIDDEN" })
			expect(policy.writeChangeApprovalRequired).not.toHaveBeenCalled()
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({ outcome: "denied", reason: "own_request" })
			)
		})

		it("refuses a malformed switch-off payload without applying it", async () => {
			fakeDatabase([
				[
					requestRow({
						type: "approval_setting",
						payload: { type: "not_a_type", required: false },
						requestedBy: "super-1",
					}),
				],
			])

			await expect(service.approve(5, "super-2")).rejects.toMatchObject({
				code: "INTERNAL_SERVER_ERROR",
			})
			expect(policy.writeChangeApprovalRequired).not.toHaveBeenCalled()
		})
	})

	// RON-254 (R209): one Super Admin cannot approve their own requests.
	describe("approvers", () => {
		it("warns while fewer than two active approvers exist", async () => {
			fakeDatabase([], ["super-1"])

			await expect(service.approvers()).resolves.toEqual({
				approverCount: 1,
				minimum: 2,
				belowMinimum: true,
			})
		})

		it("clears the warning once a second approver exists", async () => {
			fakeDatabase([], ["super-1", "super-2"])

			await expect(service.approvers()).resolves.toMatchObject({
				approverCount: 2,
				belowMinimum: false,
			})
		})

		it("lets a second approver, added later, approve a request made while only one existed", async () => {
			service.register("service_fee", jest.fn().mockResolvedValue(undefined))
			// Made by the only approver: nobody else was told about it.
			const made = fakeDatabase([[]], ["super-1"])
			await service.submit("service_fee", change, "super-1")
			expect(made.inserts).toHaveLength(1)
			expect(enqueue).not.toHaveBeenCalled()

			// admin2 is added later and approves it.
			const later = fakeDatabase(
				[
					[requestRow({ requestedBy: "super-1" })],
					[
						{
							request: requestRow({
								requestedBy: "super-1",
								status: "approved",
								decidedBy: "super-2",
								decidedAt: NOW,
							}),
							requestedByEmail: "admin@qsps.local",
							decidedByEmail: "admin2@qsps.local",
						},
					],
				],
				["super-1", "super-2"]
			)

			await expect(service.approve(5, "super-2")).resolves.toMatchObject({ status: "approved" })
			expect(later.updates[0]).toMatchObject({ status: "approved", decidedBy: "super-2" })
		})
	})
})
