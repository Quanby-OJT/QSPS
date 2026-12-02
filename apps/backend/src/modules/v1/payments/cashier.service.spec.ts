import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { ResolvedScope } from "@/common/scope/scope-match"

import { CashierService } from "./cashier.service"
import type { PaymentService } from "./payments.service"
import type { ReceiptService } from "./receipts.service"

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

// Loading these would pull in the PDF library, env config and @repo/contracts
// runtime code; the tests pass stand-ins instead.
jest.mock("./payments.service", () => ({ PaymentService: jest.fn() }))
jest.mock("./receipts.service", () => ({ ReceiptService: jest.fn() }))

const STARTS = new Date("2026-11-25T00:00:00.000Z")
const ENDS = new Date("2026-11-25T04:00:00.000Z")

const unpaid = {
	id: 31,
	referenceNumber: "QSPS-261124-AB12CD",
	status: "pending_payment",
	totalCentavos: 150000,
	clientName: "Sam Rivera",
	clientEmail: "sam@qsps.local",
}

function item(overrides: Record<string, unknown> = {}) {
	return {
		bookingId: 31,
		serviceName: "Yellow fever vaccination",
		locationName: "Bacolod",
		startsAt: STARTS,
		endsAt: ENDS,
		feeCentavos: 150000,
		serviceCategoryId: 3,
		locationId: 5,
		...overrides,
	}
}

/** Each `select` resolves to the next entry, however the query ends. */
function fakeDatabase(selects: unknown[][]) {
	const queue = [...selects]
	const conditions: unknown[] = []
	;(db.select as jest.Mock).mockImplementation(() => {
		const rows = queue.shift() ?? []
		const chain: Record<string, unknown> = {
			then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) =>
				Promise.resolve(rows).then(resolve, reject),
			from: () => chain,
			innerJoin: () => chain,
			leftJoin: () => chain,
			where: (condition: unknown) => {
				conditions.push(condition)
				return chain
			},
			orderBy: () => chain,
			limit: () => Promise.resolve(rows),
		}
		return chain
	})
	return { conditions }
}

function fakeTransactionDatabase(
	selects: unknown[][],
	insertedRow?: unknown,
	updatedRow?: unknown
) {
	const queue = [...selects]
	const tx = {
		execute: jest.fn(),
		select: jest.fn(() => {
			const rows = queue.shift() ?? []
			const chain: Record<string, unknown> = {
				then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) =>
					Promise.resolve(rows).then(resolve, reject),
				from: () => chain,
				where: () => chain,
				for: () => chain,
				limit: () => Promise.resolve(rows),
			}
			return chain
		}),
		insert: jest.fn(() => ({
			values: () => ({
				returning: () => Promise.resolve(insertedRow ? [insertedRow] : []),
			}),
		})),
		update: jest.fn(() => ({
			set: () => ({
				where: () => ({
					returning: () => Promise.resolve(updatedRow ? [updatedRow] : []),
				}),
			}),
		})),
	}
	jest.mocked(db.transaction).mockImplementation(callback => callback(tx as never) as never)
	return tx
}

const atBacolod: ResolvedScope = {
	nationwide: false,
	entries: [{ serviceCategoryId: null, locationId: 5 }],
}
const atManila: ResolvedScope = {
	nationwide: false,
	entries: [{ serviceCategoryId: null, locationId: 9 }],
}

describe("CashierService (PAY-4)", () => {
	let audit: { record: jest.Mock }
	let paymentService: { collectOnsite: jest.Mock }
	let receiptService: { renderForStaff: jest.Mock }
	let service: CashierService

	beforeEach(() => {
		jest.clearAllMocks()
		audit = { record: jest.fn().mockResolvedValue(undefined) }
		paymentService = { collectOnsite: jest.fn() }
		receiptService = { renderForStaff: jest.fn() }
		service = new CashierService(
			audit as unknown as AuditService,
			paymentService as unknown as PaymentService,
			receiptService as unknown as ReceiptService
		)
	})

	describe("search", () => {
		it("finds a booking by its Reference Number, scanned or typed in lower case, with the fee breakdown", async () => {
			fakeDatabase([[unpaid], [item()], []])

			const result = await service.search(" qsps-261124-ab12cd ", "cashier-1", atBacolod)

			expect(result.bookings).toEqual([
				{
					bookingId: 31,
					referenceNumber: "QSPS-261124-AB12CD",
					status: "pending_payment",
					clientName: "Sam Rivera",
					clientEmail: "sam@qsps.local",
					items: [
						{
							serviceName: "Yellow fever vaccination",
							locationName: "Bacolod",
							startsAt: STARTS,
							endsAt: ENDS,
							feeCentavos: 150000,
						},
					],
					totalCentavos: 150000,
					paidPayment: null,
				},
			])
		})

		it("shows a paid booking with its receipt, so its status is clear and it can be reprinted", async () => {
			fakeDatabase([
				[{ ...unpaid, status: "paid" }],
				[item()],
				[{ paymentId: 91, receiptNumber: "QSPS-R-261124-000091" }],
			])

			const result = await service.search("QSPS-261124-AB12CD", "cashier-1", atBacolod)

			expect(result.bookings[0]).toMatchObject({
				status: "paid",
				paidPayment: { paymentId: 91, receiptNumber: "QSPS-R-261124-000091" },
			})
		})

		it("answers 404 and audits a denial for a Reference Number at another Location", async () => {
			fakeDatabase([[unpaid], [item()]])

			await expect(
				service.search("QSPS-261124-AB12CD", "cashier-2", atManila)
			).rejects.toMatchObject({
				code: "NOT_FOUND",
			})
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "scope.check",
					outcome: "denied",
					actorId: "cashier-2",
					targetType: "booking",
					targetId: "31",
				})
			)
		})

		it("returns nothing for an unknown Reference Number", async () => {
			fakeDatabase([[]])

			await expect(service.search("QSPS-261124-ZZZZZZ", "cashier-1", atBacolod)).resolves.toEqual({
				bookings: [],
			})
		})

		it("by name or email, leaves out bookings outside the cashier's Scope", async () => {
			const other = { ...unpaid, id: 32, referenceNumber: "QSPS-261124-CD34EF" }
			fakeDatabase([
				[unpaid, other],
				[item(), item({ bookingId: 32, locationId: 9, locationName: "Manila" })],
				[],
			])

			const result = await service.search("Sam", "cashier-1", atBacolod)

			expect(result.bookings.map(booking => booking.referenceNumber)).toEqual([
				"QSPS-261124-AB12CD",
			])
		})

		it("needs a signed-in cashier", async () => {
			await expect(service.search("Sam", null)).rejects.toMatchObject({ code: "UNAUTHORIZED" })
		})
	})

	describe("collect", () => {
		const input = {
			bookingId: 31,
			tenderType: "cash" as const,
			amountDueCentavos: 150000,
			amountReceivedCentavos: 150000,
		}

		it("checks Scope, then records the payment through PaymentService as the cashier", async () => {
			fakeDatabase([[unpaid], [item()]])
			paymentService.collectOnsite.mockResolvedValue({ paymentId: 91 })

			await expect(service.collect(input, "cashier-1", atBacolod)).resolves.toEqual({
				paymentId: 91,
			})
			expect(paymentService.collectOnsite).toHaveBeenCalledWith(
				input,
				"cashier-1",
				expect.any(Date)
			)
		})

		it("answers 404, audits the denial and records nothing outside Scope", async () => {
			fakeDatabase([[unpaid], [item()]])

			await expect(service.collect(input, "cashier-2", atManila)).rejects.toMatchObject({
				code: "NOT_FOUND",
			})
			expect(paymentService.collectOnsite).not.toHaveBeenCalled()
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({ action: "scope.check", outcome: "denied" })
			)
		})

		it("answers 404 for a booking that does not exist", async () => {
			fakeDatabase([[]])

			await expect(service.collect(input, "cashier-1", atBacolod)).rejects.toMatchObject({
				code: "NOT_FOUND",
			})
			expect(paymentService.collectOnsite).not.toHaveBeenCalled()
		})
	})

	describe("receipt", () => {
		it("prints the passbook layout for a booking in Scope", async () => {
			fakeDatabase([[{ bookingId: 31 }], [unpaid], [item()]])
			receiptService.renderForStaff.mockResolvedValue({
				fileName: "r.pdf",
				pdf: Buffer.from("%PDF-"),
			})

			await service.receipt(91, "passbook", "cashier-1", atBacolod)

			expect(receiptService.renderForStaff).toHaveBeenCalledWith(91, "passbook")
		})

		it("refuses a receipt for a booking outside Scope", async () => {
			fakeDatabase([[{ bookingId: 31 }], [unpaid], [item()]])

			await expect(service.receipt(91, "a4", "cashier-2", atManila)).rejects.toMatchObject({
				code: "NOT_FOUND",
			})
			expect(receiptService.renderForStaff).not.toHaveBeenCalled()
		})
	})

	describe("offline queue and cashier sessions (OFF-3)", () => {
		it("returns today's scoped queue without client details", async () => {
			fakeDatabase([[{ id: 31 }], [unpaid], [item()]])

			const result = await service.todayQueue(
				"cashier-1",
				atBacolod,
				new Date("2026-11-25T01:00:00.000Z")
			)

			expect(result).toMatchObject({
				businessDate: "2026-11-25",
				bookings: [
					{
						bookingId: 31,
						referenceNumber: "QSPS-261124-AB12CD",
						status: "pending_payment",
						totalCentavos: 150000,
					},
				],
			})
			expect(result.bookings[0]).not.toHaveProperty("clientName")
			expect(result.bookings[0]).not.toHaveProperty("clientEmail")
		})

		it("returns the cashier's latest closed session so its final summary remains available", async () => {
			const latestSession = {
				id: 70,
				cashierId: "cashier-1",
				openedAt: STARTS,
				closedAt: ENDS,
			}
			fakeDatabase([[], [latestSession]])

			await expect(service.currentSession("cashier-1")).resolves.toEqual({
				session: null,
				latestSession,
			})
		})

		it("requires an authenticated cashier to read their session", async () => {
			await expect(service.currentSession(null)).rejects.toMatchObject({
				code: "UNAUTHORIZED",
			})
		})

		it("opens one work session and audits it in the same transaction", async () => {
			const opened = {
				id: 71,
				cashierId: "cashier-1",
				openedAt: STARTS,
				closedAt: null,
			}
			const tx = fakeTransactionDatabase([[]], opened)

			await expect(service.openSession("cashier-1", STARTS)).resolves.toEqual(opened)
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "cashier.session.open",
					targetId: "71",
					oldValue: null,
					newValue: { status: "open", changedFields: ["openedAt"] },
				}),
				tx
			)
		})

		it("refuses a second active session for the cashier", async () => {
			fakeTransactionDatabase([[{ id: 71 }]])

			await expect(service.openSession("cashier-1", STARTS)).rejects.toMatchObject({
				code: "CONFLICT",
			})
			expect(audit.record).not.toHaveBeenCalled()
		})

		it("closes and audits only the cashier's own open session", async () => {
			const opened = {
				id: 71,
				cashierId: "cashier-1",
				openedAt: STARTS,
				closedAt: null,
			}
			const closed = { ...opened, closedAt: ENDS }
			const tx = fakeTransactionDatabase([[opened]], undefined, closed)

			await expect(service.closeSession(71, "cashier-1", ENDS)).resolves.toEqual(closed)
			expect(audit.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "cashier.session.close",
					targetId: "71",
					oldValue: { closedAt: null },
					newValue: { closedAt: ENDS, changedFields: ["closedAt"] },
				}),
				tx
			)
		})

		it("summarizes provisional amounts and operation states for the session owner", async () => {
			fakeDatabase([
				[{ id: 71, cashierId: "cashier-1" }],
				[
					{
						kind: "onsite-payment",
						status: "applied",
						payload: { amountDueCentavos: 150000 },
					},
					{
						kind: "onsite-payment",
						status: "held",
						payload: { amountDueCentavos: 25000 },
					},
					{
						kind: "onsite-payment",
						status: "conflict",
						payload: { amountDueCentavos: 50000 },
					},
				],
			])

			await expect(service.sessionSummary(71, "cashier-1")).resolves.toEqual({
				sessionId: 71,
				provisionalTotalCentavos: 225000,
				confirmedCount: 1,
				pendingCount: 1,
				conflictCount: 1,
			})
		})

		it("does not expose another cashier's session summary", async () => {
			fakeDatabase([[{ id: 71, cashierId: "cashier-2" }]])

			await expect(service.sessionSummary(71, "cashier-1")).rejects.toMatchObject({
				code: "NOT_FOUND",
			})
		})
	})
})
