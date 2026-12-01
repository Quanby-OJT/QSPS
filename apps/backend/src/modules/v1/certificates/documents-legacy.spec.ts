import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import type { PdfService } from "@/common/pdf/pdf.service"

import type { BookingService, Transaction } from "../bookings/bookings.service"
import type { LegacyDocumentInput } from "../migration/import-rules"
import { DocumentService } from "./documents.service"
import type { LegacyQrResolver } from "./legacy-qr-resolver"

// BookingService loads PolicyService, which loads @repo/contracts (ESM only).
jest.mock("@/common/policy/policy.service", () => ({
	PolicyService: jest.fn(),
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

const issuedAt = new Date("2019-03-13T16:00:00.000Z")
const revokedAt = new Date("2026-12-01T03:00:00.000Z")

/** A made-up legacy document as the verification query returns it. */
const legacyRow = (overrides: Record<string, unknown> = {}) => ({
	documentType: "icv-record",
	documentNumber: "BOQ/2019/0042",
	verificationToken: "AbCdEfGhIjKlMnOpQrStUv",
	status: "valid",
	issuedAt,
	updatedAt: issuedAt,
	validUntil: null,
	payload: { holder: { name: "Test Holder One", birthDate: "1985-06-30" }, legacy: true },
	issuingLocation: "Manila",
	...overrides,
})

/** db.select().from().innerJoin().where().limit() resolving to rows. */
function selectReturns(rows: unknown[]) {
	const where = jest.fn().mockReturnValue({ limit: () => Promise.resolve(rows) })
	jest.mocked(db.select).mockReturnValue({
		from: () => ({ innerJoin: () => ({ where }) }),
	} as never)
	return where
}

const input: LegacyDocumentInput = {
	legacyId: "D-1",
	documentType: "icv-record",
	documentNumber: "BOQ/2019/0042",
	issuedAt,
	locationId: 3,
	status: "valid",
	validUntil: null,
	holderName: "Test Holder One",
	holderBirthDate: "1985-06-30",
}

/** A transaction whose first select returns `existing` and whose insert returns `inserted`. */
function fakeTx(existing: unknown[], inserted: unknown[]) {
	const values = jest.fn().mockReturnValue({
		onConflictDoNothing: () => ({ returning: () => Promise.resolve(inserted) }),
	})
	const tx = {
		select: () => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve(existing) }) }) }),
		insert: jest.fn().mockReturnValue({ values }),
	}
	return { tx: tx as unknown as Transaction, values, insert: tx.insert }
}

describe("DocumentService legacy documents (MIG-4)", () => {
	let service: DocumentService
	let auditService: { record: jest.Mock }
	let resolver: { resolve: jest.Mock }

	beforeEach(() => {
		jest.clearAllMocks()
		auditService = { record: jest.fn() }
		resolver = { resolve: jest.fn().mockReturnValue("D-1") }
		service = new DocumentService(
			auditService as unknown as AuditService,
			{} as BookingService,
			{} as PdfService,
			undefined,
			undefined,
			resolver as LegacyQrResolver
		)
	})

	describe("verification by old QR code", () => {
		it("shows a legacy document the resolver names, holder masked, birth date never returned", async () => {
			selectReturns([legacyRow()])

			const result = await service.verifyLegacy({ content: "https://old.example/verify?id=D-1" })

			expect(resolver.resolve).toHaveBeenCalledWith("https://old.example/verify?id=D-1")
			expect(result).toEqual({
				documentType: "icv-record",
				documentTitle: "International Certificate of Vaccination record",
				documentNumber: "BOQ/2019/0042",
				holderName: "T*** H*** O***",
				issuingLocation: "Manila",
				issuedAt,
				status: "valid",
				validUntil: null,
				statusChangedAt: null,
			})
			expect(JSON.stringify(result)).not.toContain("1985")
		})

		it("reflects a revocation made in QSPS", async () => {
			selectReturns([legacyRow({ status: "revoked", updatedAt: revokedAt })])

			await expect(service.verifyLegacy({ content: "D-1" })).resolves.toMatchObject({
				status: "revoked",
				statusChangedAt: revokedAt,
			})
		})

		it("answers the same 404 when the content names nothing or nothing matches", async () => {
			resolver.resolve.mockReturnValueOnce(null)
			await expect(service.verifyLegacy({ content: "???" })).rejects.toMatchObject({
				code: "NOT_FOUND",
				message: "No record found",
			})
			expect(db.select).not.toHaveBeenCalled()

			selectReturns([])
			await expect(service.verifyLegacy({ content: "D-404" })).rejects.toMatchObject({
				code: "NOT_FOUND",
				message: "No record found",
			})
		})
	})

	describe("verification by number and birth date", () => {
		it("shows the document when the holder's birth date matches", async () => {
			selectReturns([legacyRow()])

			await expect(
				service.verifyLegacyByNumber({ documentNumber: "BOQ/2019/0042", birthDate: "1985-06-30" })
			).resolves.toMatchObject({ documentNumber: "BOQ/2019/0042", status: "valid" })
		})

		it.each([
			["a wrong birth date", [legacyRow()], "1985-07-01"],
			["no such number", [], "1985-06-30"],
			[
				"a document imported without a birth date",
				[legacyRow({ payload: { holder: { name: "X" } } })],
				"1985-06-30",
			],
		])("answers no record for %s", async (_case, rows, birthDate) => {
			selectReturns(rows)

			await expect(
				service.verifyLegacyByNumber({ documentNumber: "BOQ/2019/0042", birthDate })
			).rejects.toMatchObject({ code: "NOT_FOUND", message: "No record found" })
		})
	})

	describe("importLegacy", () => {
		it("inserts a legacy document with a new token and audits it without personal data", async () => {
			const { tx, values } = fakeTx([], [{ id: 51 }])

			await expect(service.importLegacy(tx, input, "admin-1")).resolves.toEqual({
				outcome: "imported",
				targetId: "51",
			})

			const written = values.mock.calls[0]?.[0] as Record<string, unknown>
			expect(written).toMatchObject({
				bookingItemId: null,
				documentType: "icv-record",
				documentNumber: "BOQ/2019/0042",
				issuingLocationId: 3,
				issuedBy: null,
				issuedAt,
				status: "valid",
				source: "legacy",
				statusReason: null,
				legacyId: "D-1",
				payload: { holder: { name: "Test Holder One", birthDate: "1985-06-30" }, legacy: true },
			})
			expect(written.verificationToken).toMatch(/^[A-Za-z0-9_-]{22}$/)

			const audit = auditService.record.mock.calls[0]?.[0] as Record<string, unknown>
			expect(audit).toMatchObject({ action: "document.import", targetId: "51", actorId: "admin-1" })
			expect(JSON.stringify(audit)).not.toContain("Test Holder")
			expect(JSON.stringify(audit)).not.toContain("1985")
		})

		it("keeps a revoked status with its reason", async () => {
			const { tx, values } = fakeTx([], [{ id: 52 }])

			await service.importLegacy(tx, { ...input, status: "revoked" }, null)

			expect(values.mock.calls[0]?.[0]).toMatchObject({
				status: "revoked",
				statusReason: "Revoked in the legacy system",
			})
		})

		it("skips a document already imported, writing nothing", async () => {
			const { tx, insert } = fakeTx([{ id: 40 }], [])

			await expect(service.importLegacy(tx, input, "admin-1")).resolves.toEqual({
				outcome: "skipped",
				targetId: "40",
			})
			expect(insert).not.toHaveBeenCalled()
			expect(auditService.record).not.toHaveBeenCalled()
		})

		it("refuses a number already taken, so the import marks the row invalid", async () => {
			const { tx } = fakeTx([], [])

			await expect(service.importLegacy(tx, input, "admin-1")).rejects.toMatchObject({
				code: "CONFLICT",
			})
			expect(auditService.record).not.toHaveBeenCalled()
		})
	})
})
