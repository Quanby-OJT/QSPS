import { eq } from "drizzle-orm"

import { services } from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import type { ChangeApprovalService } from "@/common/change-approval/change-approval.service"
import { db } from "@/common/database/database.client"

import { ServicesService } from "./services.service"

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

// ADM-10: the approval service is replaced by a stub in each test.
jest.mock("@/common/change-approval/change-approval.service", () => ({
	ChangeApprovalService: jest.fn(),
}))

jest.mock("@/common/database/database.client", () => ({
	db: {
		select: jest.fn(),
		transaction: jest.fn(),
	},
}))

const makeService = (overrides: Record<string, unknown> = {}) => ({
	id: 42,
	serviceCategoryId: 3,
	code: "YF-VAX",
	name: "Yellow fever vaccination",
	feeCentavos: 12500,
	requiresApproval: true,
	documentType: null,
	autoIssue: true,
	isActive: true,
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
	updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	...overrides,
})

const makeCategory = () => ({ id: 3, code: "immunization", name: "Immunization" })

/** select().from().where() resolving to rows. */
const selectRows = (rows: unknown[]) => ({
	from: () => ({ where: () => Promise.resolve(rows) }),
})
/** select().from().where().limit() resolving to rows. */
const selectLimited = (rows: unknown[]) => ({
	from: () => ({ where: () => ({ limit: () => Promise.resolve(rows) }) }),
})

function mockTransaction(tx: Record<string, unknown>) {
	jest.mocked(db.transaction).mockImplementation(callback => callback(tx as never) as never)
	return tx
}

describe("ServicesService", () => {
	let service: ServicesService
	let auditService: { record: jest.Mock }
	let changeApproval: {
		register: jest.Mock
		isRequired: jest.Mock
		assertNoPending: jest.Mock
		submit: jest.Mock
	}

	beforeEach(() => {
		jest.clearAllMocks()
		auditService = { record: jest.fn().mockResolvedValue(undefined) }
		// ADM-10: approval off unless a test turns it on.
		changeApproval = {
			register: jest.fn(),
			isRequired: jest.fn().mockResolvedValue(false),
			assertNoPending: jest.fn().mockResolvedValue(undefined),
			submit: jest.fn().mockResolvedValue(null),
		}
		service = new ServicesService(
			auditService as unknown as AuditService,
			changeApproval as unknown as ChangeApprovalService
		)
	})

	it("creates a service with its code, fee, approval setting and document type, and audits it", async () => {
		const created = makeService({ documentType: "icv-record" })
		const values = jest.fn().mockReturnValue({
			onConflictDoNothing: () => ({ returning: () => Promise.resolve([created]) }),
		})
		const tx = mockTransaction({
			select: jest
				.fn()
				.mockReturnValueOnce(selectRows([makeCategory()]))
				.mockReturnValueOnce(selectLimited([])),
			insert: jest.fn().mockReturnValue({ values }),
		})

		await expect(
			service.create(
				{
					serviceCategoryId: 3,
					code: "YF-VAX",
					name: "Yellow fever vaccination",
					feeCentavos: 12500,
					requiresApproval: true,
					documentType: "icv-record",
				},
				"staff-1"
			)
		).resolves.toMatchObject({
			code: "YF-VAX",
			categoryCode: "immunization",
			requiresApproval: true,
			documentType: "icv-record",
			isActive: true,
		})

		// Left out, auto-issue defaults to on.
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({ code: "YF-VAX", documentType: "icv-record", autoIssue: true })
		)
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "services",
				action: "service.create",
				actorId: "staff-1",
				targetId: "42",
				oldValue: null,
				newValue: expect.objectContaining({ code: "YF-VAX", feeCentavos: 12500 }),
			}),
			tx
		)
	})

	it("refuses a duplicate service code without writing or auditing", async () => {
		const insert = jest.fn()
		mockTransaction({
			select: jest
				.fn()
				.mockReturnValueOnce(selectRows([makeCategory()]))
				.mockReturnValueOnce(selectLimited([{ id: 7 }])),
			insert,
		})

		await expect(
			service.create(
				{
					serviceCategoryId: 3,
					code: "YF-VAX",
					name: "Another name",
					feeCentavos: 100,
					requiresApproval: false,
				},
				"staff-1"
			)
		).rejects.toMatchObject({ code: "CONFLICT" })
		expect(insert).not.toHaveBeenCalled()
		expect(auditService.record).not.toHaveBeenCalled()
	})

	it("audits fee changes with the previous and current centavo values in the transaction", async () => {
		const current = makeService()
		const updated = makeService({ feeCentavos: 15000 })
		const returning = jest.fn().mockResolvedValue([updated])
		const set = jest.fn().mockReturnValue({ where: () => ({ returning }) })
		const tx = mockTransaction({
			select: jest
				.fn()
				.mockReturnValueOnce(selectRows([current]))
				.mockReturnValueOnce(selectRows([makeCategory()]))
				.mockReturnValueOnce(selectLimited([])),
			update: jest.fn().mockReturnValue({ set }),
		})

		await expect(service.update({ id: 42, feeCentavos: 15000 }, "staff-1")).resolves.toMatchObject({
			id: 42,
			feeCentavos: 15000,
		})

		// An update that does not mention the document type or auto-issue keeps them.
		expect(set).toHaveBeenCalledWith(
			expect.objectContaining({ feeCentavos: 15000, documentType: null, autoIssue: true })
		)
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "service.fee.update",
				targetId: "42",
				oldValue: expect.objectContaining({ feeCentavos: 12500 }),
				newValue: expect.objectContaining({ feeCentavos: 15000 }),
			}),
			tx
		)
	})

	it("turns auto-issue off and audits the old and new setting", async () => {
		const current = makeService({ documentType: "icv-record" })
		const updated = makeService({ documentType: "icv-record", autoIssue: false })
		const returning = jest.fn().mockResolvedValue([updated])
		const set = jest.fn().mockReturnValue({ where: () => ({ returning }) })
		const tx = mockTransaction({
			select: jest
				.fn()
				.mockReturnValueOnce(selectRows([current]))
				.mockReturnValueOnce(selectRows([makeCategory()]))
				.mockReturnValueOnce(selectLimited([])),
			update: jest.fn().mockReturnValue({ set }),
		})

		await expect(service.update({ id: 42, autoIssue: false }, "staff-1")).resolves.toMatchObject({
			id: 42,
			documentType: "icv-record",
			autoIssue: false,
		})

		expect(set).toHaveBeenCalledWith(
			expect.objectContaining({ documentType: "icv-record", autoIssue: false })
		)
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "service.update",
				oldValue: expect.objectContaining({ autoIssue: true }),
				newValue: expect.objectContaining({ autoIssue: false }),
			}),
			tx
		)
	})

	it("ADM-10: holds a fee change for approval and keeps the live fee", async () => {
		changeApproval.isRequired.mockResolvedValue(true)
		changeApproval.submit.mockResolvedValue(9)
		jest
			.mocked(db.select)
			.mockReturnValueOnce(selectRows([makeService()]) as never)
			.mockReturnValueOnce({
				from: () => ({
					innerJoin: () => ({
						where: () => Promise.resolve([{ service: makeService(), category: makeCategory() }]),
					}),
				}),
			} as never)

		await expect(service.update({ id: 42, feeCentavos: 15000 }, "staff-1")).resolves.toMatchObject({
			id: 42,
			feeCentavos: 12500,
			pendingChangeRequestId: 9,
		})
		expect(changeApproval.assertNoPending).toHaveBeenCalledWith(
			"service_fee",
			"42",
			"Yellow fever vaccination (YF-VAX)"
		)
		expect(changeApproval.submit).toHaveBeenCalledWith(
			"service_fee",
			expect.objectContaining({
				payload: { serviceId: 42, feeCentavos: 15000 },
				oldValue: { feeCentavos: 12500 },
				newValue: { feeCentavos: 15000 },
			}),
			"staff-1"
		)
		expect(db.transaction).not.toHaveBeenCalled()
		expect(auditService.record).not.toHaveBeenCalled()
	})

	it("ADM-10: saves the other fields now and holds only the fee", async () => {
		changeApproval.isRequired.mockResolvedValue(true)
		changeApproval.submit.mockResolvedValue(9)
		const current = makeService()
		const renamed = makeService({ name: "Yellow fever vaccine" })
		const returning = jest.fn().mockResolvedValue([renamed])
		const set = jest.fn().mockReturnValue({ where: () => ({ returning }) })
		jest.mocked(db.select).mockReturnValueOnce(selectRows([current]) as never)
		mockTransaction({
			select: jest
				.fn()
				.mockReturnValueOnce(selectRows([current]))
				.mockReturnValueOnce(selectRows([makeCategory()]))
				.mockReturnValueOnce(selectLimited([])),
			update: jest.fn().mockReturnValue({ set }),
		})

		await expect(
			service.update({ id: 42, name: "Yellow fever vaccine", feeCentavos: 15000 }, "staff-1")
		).resolves.toMatchObject({
			name: "Yellow fever vaccine",
			feeCentavos: 12500,
			pendingChangeRequestId: 9,
		})
		expect(set).toHaveBeenCalledWith(expect.objectContaining({ feeCentavos: 12500 }))
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({ action: "service.update" }),
			expect.anything()
		)
	})

	it("ADM-10: applies an approved fee and audits it with the approver as actor", async () => {
		service.onModuleInit()
		const [type, applier] = changeApproval.register.mock.calls[0] as [
			string,
			(payload: Record<string, unknown>, tx: unknown, approverId: string) => Promise<unknown>,
		]
		const returning = jest.fn().mockResolvedValue([makeService({ feeCentavos: 15000 })])
		const tx = {
			select: () => ({
				from: () => ({ where: () => ({ for: () => Promise.resolve([makeService()]) }) }),
			}),
			update: () => ({ set: () => ({ where: () => ({ returning }) }) }),
		}

		await applier({ serviceId: 42, feeCentavos: 15000 }, tx, "super-1")

		expect(type).toBe("service_fee")
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "service.fee.update",
				actorId: "super-1",
				oldValue: expect.objectContaining({ feeCentavos: 12500 }),
				newValue: expect.objectContaining({ feeCentavos: 15000 }),
			}),
			tx
		)
	})

	it("lists only active services in the catalog", async () => {
		const orderBy = jest
			.fn()
			.mockResolvedValue([{ service: makeService(), category: makeCategory() }])
		const where = jest.fn().mockReturnValue({ orderBy })
		const innerJoin = jest.fn().mockReturnValue({ where })
		jest.mocked(db.select).mockReturnValue({ from: () => ({ innerJoin }) } as never)

		await expect(service.listAvailable()).resolves.toMatchObject([
			{ id: 42, code: "YF-VAX", categoryCode: "immunization" },
		])
		expect(where).toHaveBeenCalledWith(eq(services.isActive, true))
	})
})
