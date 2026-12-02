import { Inject, Injectable } from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type {
	CloseCollectionDayInput,
	CollectionOverview,
	CollectionReceipt,
	CollectionReportDetail,
	CollectionReportList,
	CollectionReportSummary,
	DepositSlipUpload,
	ListCollectionReportsInput,
	OpenCollectionDay,
	OpenCollectionDayList,
	RecordDepositInput,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	collectionReports,
	deposits,
	locations,
	payments,
	receipts,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { ExportService, type ExportResult } from "@/common/export/export.service"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import { inScope, NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"
import { sniffContentType } from "@/common/storage/content-type"
import { FILE_STORAGE, type FileStorage } from "@/common/storage/file-storage"
import { manilaDateOf } from "@/modules/v1/schedules/manila-time"

import type { Transaction } from "../bookings/bookings.service"
import { isOverdue, totalsOf } from "./collection-days"
import { ONSITE_PROVIDER_CODE } from "./providers/payment-provider"

const AUDIT_DOMAIN_PAYMENTS = "payments"
type Executor = typeof db | Transaction

/** Statuses of an onsite collection that count as money collected that day. */
const COLLECTED_STATUSES = ["succeeded", "refunded"] as const

const SLIP_MAX_BYTES = 5 * 1024 * 1024
const SLIP_EXTENSIONS = {
	"application/pdf": "pdf",
	"image/jpeg": "jpg",
	"image/png": "png",
} as const
/** A user id that can name a storage folder (Better Auth ids always can). */
const USER_FOLDER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

const NOT_FOUND_MESSAGE = "Collection report not found"

/** Who is asking: the collecting officer for their own reports, or a supervisor within Scope. */
export type ReportAccess = { mode: "mine" } | { mode: "supervisor"; scope: ResolvedScope }

/** One onsite Payment not in a report yet, with the Location and Manila date it counts for. */
interface UnreportedPayment {
	paymentId: number
	collectorId: string
	collectorName: string
	tenderType: "cash" | "card" | "check" | null
	amountCentavos: number
	locationId: number
	businessDate: string
}

const MANILA_DATE_TIME = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	year: "numeric",
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
})

/** 150000 → "1,500.00" */
function pesos(centavos: number): string {
	return (centavos / 100).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

function isUniqueViolation(error: unknown): boolean {
	const code = (value: unknown) =>
		typeof value === "object" && value !== null && "code" in value
			? (value as { code?: unknown }).code
			: undefined
	return (
		code(error) === "23505" ||
		(typeof error === "object" &&
			error !== null &&
			code((error as { cause?: unknown }).cause) === "23505")
	)
}

/** Tender names as printed on the report. */
const TENDER_NAMES = { cash: "Cash", card: "Card", check: "Check" } as const

/**
 * Closing the day's collections and recording deposits (PAY-10, TOR
 * VIII.1-3, PRD A5: the RCO collects fees and deposits them, reported daily).
 *
 * A collecting officer's onsite Payments (PAY-4: provider `onsite`,
 * `collected_by` set) count for the Manila date of their e-Receipt and the
 * Location of the Booking's first item. Closing a day lists those receipts in
 * sequence with totals by tender and locks the Payments into the report
 * (`payments.collection_report_id`). Deposits, each with a photo of the bank
 * slip in private `FileStorage`, are recorded against it, and someone else
 * with `payments.deposits:verify` verifies it. A day still open after the
 * next working day is flagged overdue for supervisors.
 *
 * Officers see only their own collections; supervisors see Locations in
 * their Scope. Outside either, the answer is 404 and the denial is audited.
 * The Report of Collections and Deposits is produced as PDF and Excel through
 * `ExportService`, in a standard layout until BOQ supplies the COA form.
 */
@Injectable()
export class CollectionReportService {
	constructor(
		private readonly auditService: AuditService,
		private readonly exportService: ExportService,
		@Inject(FILE_STORAGE) private readonly storage: FileStorage
	) {}

	// ---- The collecting officer -------------------------------------------

	/** The caller's days not closed yet. */
	async myOpenDays(actorId: string | null, now: Date = new Date()): Promise<OpenCollectionDayList> {
		const collectorId = this.signedIn(actorId)
		return { days: await this.openDays(await this.unreported(db, collectorId), now) }
	}

	async myReports(
		input: ListCollectionReportsInput,
		actorId: string | null
	): Promise<CollectionReportList> {
		const collectorId = this.signedIn(actorId)
		const conditions = [eq(collectionReports.collectorId, collectorId)]
		if (input.status) conditions.push(eq(collectionReports.status, input.status))
		return { reports: await this.summaries(and(...conditions)) }
	}

	async myReport(id: number, actorId: string | null): Promise<CollectionReportDetail> {
		const collectorId = this.signedIn(actorId)
		await this.authorize(id, collectorId, { mode: "mine" })
		return this.detail(id, collectorId)
	}

	/**
	 * Close a day: the caller's unreported onsite collections at that Location
	 * on that Manila date go into one report, in receipt sequence, and are
	 * locked there. Collections made after a day was closed (but before it is
	 * verified) are added to the same report when the day is closed again.
	 */
	async close(
		input: CloseCollectionDayInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<CollectionReportDetail> {
		const collectorId = this.signedIn(actorId)
		if (input.businessDate > manilaDateOf(now)) {
			throw new ORPCError("BAD_REQUEST", {
				message: "A day can be closed only once it has started.",
			})
		}
		if (!inScope(scope, { locationId: input.locationId })) {
			await denyOutsideScope(this.auditService, collectorId, {
				type: "location",
				id: input.locationId,
				notFoundMessage: "Location not found",
			})
		}

		let id: number
		try {
			id = await db.transaction(async tx => {
				// Lock the officer's unreported collections first, so two closings
				// cannot take the same Payment.
				await tx
					.select({ id: payments.id })
					.from(payments)
					.where(this.unreportedCondition(collectorId))
					.for("update")
				const matching = (await this.unreported(tx, collectorId)).filter(
					payment =>
						payment.locationId === input.locationId && payment.businessDate === input.businessDate
				)
				if (matching.length === 0) {
					throw new ORPCError("CONFLICT", {
						message: "You have no collections to close for that day and Location.",
					})
				}

				const [existing] = await tx
					.select({ id: collectionReports.id, status: collectionReports.status })
					.from(collectionReports)
					.where(
						and(
							eq(collectionReports.collectorId, collectorId),
							eq(collectionReports.locationId, input.locationId),
							eq(collectionReports.businessDate, input.businessDate)
						)
					)
					.for("update")
				if (existing?.status === "verified") {
					throw new ORPCError("CONFLICT", {
						message:
							"This day was already verified. Ask your supervisor before closing collections for it.",
					})
				}

				let reportId = existing?.id
				if (reportId === undefined) {
					const totals = totalsOf(matching)
					const [created] = await tx
						.insert(collectionReports)
						.values({
							collectorId,
							locationId: input.locationId,
							businessDate: input.businessDate,
							status: "closed",
							...totals,
							closedAt: now,
							createdAt: now,
							updatedAt: now,
						})
						.returning({ id: collectionReports.id })
					if (!created) {
						throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The report was not saved" })
					}
					reportId = created.id
				}

				await tx
					.update(payments)
					.set({ collectionReportId: reportId, updatedAt: now })
					.where(
						inArray(
							payments.id,
							matching.map(payment => payment.paymentId)
						)
					)
				// Totals from every Payment now locked in the report.
				const locked = await tx
					.select({ tenderType: payments.tenderType, amountCentavos: payments.amountCentavos })
					.from(payments)
					.where(eq(payments.collectionReportId, reportId))
				const totals = totalsOf(locked)
				await tx
					.update(collectionReports)
					.set({ ...totals, closedAt: now, updatedAt: now })
					.where(eq(collectionReports.id, reportId))

				await this.auditService.record(
					{
						domain: AUDIT_DOMAIN_PAYMENTS,
						action: "collection_report.close",
						actorId: collectorId,
						targetType: "collection_report",
						targetId: String(reportId),
						oldValue: existing ? { status: existing.status } : null,
						newValue: {
							businessDate: input.businessDate,
							locationId: input.locationId,
							addedPayments: matching.length,
							...totals,
						},
					},
					tx
				)
				return reportId
			})
		} catch (error) {
			if (isUniqueViolation(error)) {
				throw new ORPCError("CONFLICT", { message: "This day is being closed already. Try again." })
			}
			throw error
		}
		return this.detail(id, collectorId)
	}

	/** Store a deposit slip photo or scan for the caller (JPG, PNG or PDF, at most 5 MB). */
	async uploadSlip(file: File, actorId: string | null): Promise<DepositSlipUpload> {
		const collectorId = this.signedIn(actorId)
		if (!USER_FOLDER_PATTERN.test(collectorId)) {
			throw new ORPCError("BAD_REQUEST", { message: "Files cannot be uploaded for this account" })
		}
		if (file.size === 0) throw new ORPCError("BAD_REQUEST", { message: "The file is empty" })
		if (file.size > SLIP_MAX_BYTES) {
			throw new ORPCError("BAD_REQUEST", { message: "The slip can be at most 5 MB" })
		}
		const bytes = new Uint8Array(await file.arrayBuffer())
		const contentType = sniffContentType(bytes)
		if (!contentType) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Upload a photo (JPG or PNG) or a PDF scan of the deposit slip.",
			})
		}
		const slipKey = `deposit-slips/${collectorId}/${randomUUID()}.${SLIP_EXTENSIONS[contentType]}`
		await this.storage.put(slipKey, bytes, contentType)
		await this.auditService.record({
			domain: AUDIT_DOMAIN_PAYMENTS,
			action: "deposit_slip.upload",
			actorId: collectorId,
			targetType: "file",
			targetId: slipKey,
			oldValue: null,
			newValue: { contentType, sizeBytes: bytes.length },
		})
		return { slipKey, contentType, sizeBytes: bytes.length }
	}

	/** Record a deposit against one of the caller's closed, not yet verified, days. */
	async recordDeposit(
		input: RecordDepositInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<CollectionReportDetail> {
		const collectorId = this.signedIn(actorId)
		await this.authorize(input.id, collectorId, { mode: "mine" })
		if (!input.slipKey.startsWith(`deposit-slips/${collectorId}/`)) {
			throw new ORPCError("BAD_REQUEST", { message: "Attach the photo of the deposit slip again" })
		}
		if (!(await this.storage.exists(input.slipKey))) {
			throw new ORPCError("BAD_REQUEST", { message: "Attach the photo of the deposit slip again" })
		}

		await db.transaction(async tx => {
			const [report] = await tx
				.select({
					status: collectionReports.status,
					businessDate: collectionReports.businessDate,
				})
				.from(collectionReports)
				.where(eq(collectionReports.id, input.id))
				.for("update")
			if (!report) throw new ORPCError("NOT_FOUND", { message: NOT_FOUND_MESSAGE })
			if (report.status === "verified") {
				throw new ORPCError("CONFLICT", { message: "This day was already verified." })
			}
			if (input.depositedOn < report.businessDate || input.depositedOn > manilaDateOf(now)) {
				throw new ORPCError("BAD_REQUEST", {
					message: "The deposit date must be on or after the day collected, and not in the future.",
				})
			}
			const [reused] = await tx
				.select({ id: deposits.id })
				.from(deposits)
				.where(eq(deposits.slipKey, input.slipKey))
				.limit(1)
			if (reused) {
				throw new ORPCError("CONFLICT", { message: "This slip was already recorded." })
			}
			const [deposit] = await tx
				.insert(deposits)
				.values({
					collectionReportId: input.id,
					bank: input.bank,
					depositedOn: input.depositedOn,
					reference: input.reference,
					amountCentavos: input.amountCentavos,
					slipKey: input.slipKey,
					recordedBy: collectorId,
					createdAt: now,
				})
				.returning({ id: deposits.id })
			await tx
				.update(collectionReports)
				.set({ updatedAt: now })
				.where(eq(collectionReports.id, input.id))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_PAYMENTS,
					action: "collection_report.deposit",
					actorId: collectorId,
					targetType: "collection_report",
					targetId: String(input.id),
					oldValue: null,
					newValue: {
						depositId: deposit?.id ?? null,
						bank: input.bank,
						depositedOn: input.depositedOn,
						reference: input.reference,
						amountCentavos: input.amountCentavos,
					},
				},
				tx
			)
		})
		return this.detail(input.id, collectorId)
	}

	// ---- Supervisors (payments.deposits:verify) ----------------------------

	/** Closed reports and still-open days at Locations in the caller's Scope. */
	async overview(
		input: ListCollectionReportsInput,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<CollectionOverview> {
		const reports = (
			await this.summaries(input.status ? eq(collectionReports.status, input.status) : undefined)
		).filter(report => inScope(scope, { locationId: report.locationId }))
		const openDays = (await this.openDays(await this.unreported(db), now)).filter(day =>
			inScope(scope, { locationId: day.locationId })
		)
		return { reports, openDays }
	}

	async report(
		id: number,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<CollectionReportDetail> {
		await this.authorize(id, actorId, { mode: "supervisor", scope })
		return this.detail(id, actorId)
	}

	/** Verify a closed report with deposits. Never by the officer who collected it. */
	async verify(
		id: number,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE,
		now: Date = new Date()
	): Promise<CollectionReportDetail> {
		const verifierId = this.signedIn(actorId)
		const report = await this.authorize(id, verifierId, { mode: "supervisor", scope })
		if (report.collectorId === verifierId) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_PAYMENTS,
				action: "collection_report.verify",
				outcome: "denied",
				actorId: verifierId,
				targetType: "collection_report",
				targetId: String(id),
				reason: "segregation_of_duties",
			})
			throw new ORPCError("FORBIDDEN", {
				message: "You collected this day, so another supervisor must verify it.",
			})
		}

		await db.transaction(async tx => {
			const [locked] = await tx
				.select({
					status: collectionReports.status,
					totalCentavos: collectionReports.totalCentavos,
				})
				.from(collectionReports)
				.where(eq(collectionReports.id, id))
				.for("update")
			if (!locked) throw new ORPCError("NOT_FOUND", { message: NOT_FOUND_MESSAGE })
			if (locked.status !== "closed") {
				throw new ORPCError("CONFLICT", { message: "This report was already verified." })
			}
			const [sum] = await tx
				.select({
					count: sql<number>`count(*)::int`,
					total: sql<number>`coalesce(sum(${deposits.amountCentavos}), 0)::int`,
				})
				.from(deposits)
				.where(eq(deposits.collectionReportId, id))
			if (!sum || sum.count === 0) {
				throw new ORPCError("CONFLICT", {
					message: "There are no deposits yet. A report is verified against its deposits.",
				})
			}
			await tx
				.update(collectionReports)
				.set({ status: "verified", verifiedBy: verifierId, verifiedAt: now, updatedAt: now })
				.where(eq(collectionReports.id, id))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_PAYMENTS,
					action: "collection_report.verify",
					actorId: verifierId,
					targetType: "collection_report",
					targetId: String(id),
					oldValue: { status: "closed" },
					newValue: {
						status: "verified",
						totalCentavos: locked.totalCentavos,
						depositedCentavos: sum.total,
					},
				},
				tx
			)
		})
		return this.detail(id, verifierId)
	}

	// ---- Report of Collections and Deposits, and slips ---------------------

	/** The Report of Collections and Deposits as PDF or Excel (standard layout until BOQ supplies theirs). */
	async export(
		id: number,
		format: "pdf" | "xlsx",
		actorId: string | null,
		access: ReportAccess
	): Promise<ExportResult> {
		await this.authorize(id, actorId, access)
		const report = await this.detail(id, actorId)
		type Row = {
			no: string
			receiptNumber: string
			issuedAt: string
			payor: string
			referenceNumber: string
			tender: string
			amount: string
		}
		const blank: Row = {
			no: "",
			receiptNumber: "",
			issuedAt: "",
			payor: "",
			referenceNumber: "",
			tender: "",
			amount: "",
		}
		const line = (label: string, amount: string): Row => ({ ...blank, payor: label, amount })
		const rows: Row[] = report.receipts.map((receipt, index) => ({
			no: String(index + 1),
			receiptNumber: receipt.receiptNumber,
			issuedAt: MANILA_DATE_TIME.format(receipt.issuedAt).replace(/[  ]/g, " "),
			payor: receipt.clientName,
			referenceNumber: receipt.referenceNumber,
			tender:
				receipt.paymentStatus === "refunded"
					? `${TENDER_NAMES[receipt.tenderType]} (refunded)`
					: TENDER_NAMES[receipt.tenderType],
			amount: pesos(receipt.amountCentavos),
		}))
		rows.push(
			blank,
			line("COLLECTIONS: Cash", pesos(report.cashCentavos)),
			line("COLLECTIONS: Card", pesos(report.cardCentavos)),
			line("COLLECTIONS: Check", pesos(report.checkCentavos)),
			line("TOTAL COLLECTIONS", pesos(report.totalCentavos)),
			blank,
			...report.deposits.map(deposit =>
				line(
					`DEPOSIT ${deposit.depositedOn}: ${deposit.bank}, ref. ${deposit.reference}`,
					pesos(deposit.amountCentavos)
				)
			),
			line("TOTAL DEPOSITS", pesos(report.depositedCentavos)),
			line("UNDEPOSITED BALANCE", pesos(report.undepositedCentavos))
		)

		const exported = await this.exportService.exportTable({
			format,
			fileBaseName: `RCD-${report.businessDate}-${report.id}`,
			title: "Report of Collections and Deposits",
			header: [
				"REPORT OF COLLECTIONS AND DEPOSITS",
				`Report No.: RCD-${report.id}`,
				`Collecting officer: ${report.collectorName}`,
				`Location: ${report.locationName}`,
				`Date of collections: ${report.businessDate}`,
				`Status: ${report.status === "verified" ? `Verified by ${report.verifiedByName ?? "—"}` : "Closed, not yet verified"}`,
			],
			columns: [
				{ key: "no", header: "No." },
				{ key: "receiptNumber", header: "Receipt No." },
				{ key: "issuedAt", header: "Date and time" },
				{ key: "payor", header: "Payor" },
				{ key: "referenceNumber", header: "Reference No." },
				{ key: "tender", header: "Tender" },
				{ key: "amount", header: "Amount (PHP)" },
			],
			rows,
		})
		await this.auditService.record({
			domain: AUDIT_DOMAIN_PAYMENTS,
			action: "collection_report.export",
			actorId,
			targetType: "collection_report",
			targetId: String(id),
			newValue: { format },
		})
		return exported
	}

	/** A deposit slip, for the officer who recorded it or a supervisor in Scope. */
	async slip(
		reportId: number,
		depositId: number,
		actorId: string | null,
		access: ReportAccess
	): Promise<{ fileName: string; contentType: string; body: Uint8Array }> {
		await this.authorize(reportId, actorId, access)
		const [deposit] = await db
			.select({ slipKey: deposits.slipKey })
			.from(deposits)
			.where(and(eq(deposits.id, depositId), eq(deposits.collectionReportId, reportId)))
			.limit(1)
		const body = deposit ? await this.storage.read(deposit.slipKey) : null
		const contentType = body ? sniffContentType(body) : null
		if (!body || !contentType)
			throw new ORPCError("NOT_FOUND", { message: "Deposit slip not found" })
		return {
			fileName: `deposit-slip-${depositId}.${SLIP_EXTENSIONS[contentType]}`,
			contentType,
			body,
		}
	}

	// ---- Internals ---------------------------------------------------------

	private signedIn(actorId: string | null): string {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in first" })
		return actorId
	}

	/**
	 * The report, when the caller may see it: their own (officer), or at a
	 * Location in their Scope (supervisor). Otherwise 404, audited.
	 */
	private async authorize(
		id: number,
		actorId: string | null,
		access: ReportAccess
	): Promise<{ collectorId: string; locationId: number }> {
		const [report] = await db
			.select({
				collectorId: collectionReports.collectorId,
				locationId: collectionReports.locationId,
			})
			.from(collectionReports)
			.where(eq(collectionReports.id, id))
			.limit(1)
		if (!report) throw new ORPCError("NOT_FOUND", { message: NOT_FOUND_MESSAGE })
		const allowed =
			access.mode === "mine"
				? report.collectorId === actorId
				: inScope(access.scope, { locationId: report.locationId })
		if (!allowed) {
			await denyOutsideScope(this.auditService, actorId, {
				type: "collection_report",
				id,
				notFoundMessage: NOT_FOUND_MESSAGE,
			})
		}
		return report
	}

	private unreportedCondition(collectorId?: string): SQL | undefined {
		return and(
			eq(payments.providerCode, ONSITE_PROVIDER_CODE),
			inArray(payments.status, [...COLLECTED_STATUSES]),
			isNull(payments.collectionReportId),
			collectorId ? eq(payments.collectedBy, collectorId) : isNotNull(payments.collectedBy)
		)
	}

	/**
	 * Onsite collections not in a report yet, each with its Manila date (of
	 * the e-Receipt) and Location (of the Booking's first item).
	 */
	private async unreported(executor: Executor, collectorId?: string): Promise<UnreportedPayment[]> {
		const rows = await executor
			.select({
				paymentId: payments.id,
				bookingId: payments.bookingId,
				collectorId: payments.collectedBy,
				collectorName: users.name,
				tenderType: payments.tenderType,
				amountCentavos: payments.amountCentavos,
				issuedAt: receipts.issuedAt,
			})
			.from(payments)
			.innerJoin(receipts, eq(receipts.paymentId, payments.id))
			.innerJoin(users, eq(users.id, payments.collectedBy))
			.where(this.unreportedCondition(collectorId))
			.orderBy(asc(receipts.receiptNumber))
		if (rows.length === 0) return []

		const items = await executor
			.select({ bookingId: bookingItems.bookingId, locationId: bookingItems.locationId })
			.from(bookingItems)
			.where(
				inArray(
					bookingItems.bookingId,
					rows.map(row => row.bookingId)
				)
			)
			.orderBy(asc(bookingItems.id))
		const firstLocation = new Map<number, number>()
		for (const item of items) {
			if (!firstLocation.has(item.bookingId)) firstLocation.set(item.bookingId, item.locationId)
		}

		return rows.flatMap(row => {
			const locationId = firstLocation.get(row.bookingId)
			if (locationId === undefined || row.collectorId === null) return []
			return [
				{
					paymentId: row.paymentId,
					collectorId: row.collectorId,
					collectorName: row.collectorName,
					tenderType: row.tenderType,
					amountCentavos: row.amountCentavos,
					locationId,
					businessDate: manilaDateOf(row.issuedAt),
				},
			]
		})
	}

	/** Group unreported collections into open days, oldest first. */
	private async openDays(rows: UnreportedPayment[], now: Date): Promise<OpenCollectionDay[]> {
		if (rows.length === 0) return []
		const names = new Map(
			(
				await db
					.select({ id: locations.id, name: locations.name })
					.from(locations)
					.where(
						inArray(
							locations.id,
							rows.map(row => row.locationId)
						)
					)
			).map(location => [location.id, location.name])
		)
		const groups = new Map<string, UnreportedPayment[]>()
		for (const row of rows) {
			const key = `${row.collectorId}|${row.locationId}|${row.businessDate}`
			groups.set(key, [...(groups.get(key) ?? []), row])
		}
		const today = manilaDateOf(now)
		return [...groups.values()]
			.flatMap(group => {
				const [first] = group
				if (!first) return []
				return [
					{
						collectorId: first.collectorId,
						collectorName: first.collectorName,
						locationId: first.locationId,
						locationName: names.get(first.locationId) ?? "",
						businessDate: first.businessDate,
						overdue: isOverdue(first.businessDate, today),
						...totalsOf(group),
					},
				]
			})
			.sort((a, b) => a.businessDate.localeCompare(b.businessDate))
	}

	private async summaries(where: SQL | undefined, limit = 200): Promise<CollectionReportSummary[]> {
		const collector = alias(users, "collection_collector")
		const verifier = alias(users, "collection_verifier")
		const deposited = db
			.select({
				reportId: deposits.collectionReportId,
				total: sql<number>`coalesce(sum(${deposits.amountCentavos}), 0)::int`.as("total"),
			})
			.from(deposits)
			.groupBy(deposits.collectionReportId)
			.as("deposited")
		const rows = await db
			.select({
				id: collectionReports.id,
				collectorId: collectionReports.collectorId,
				collectorName: collector.name,
				locationId: collectionReports.locationId,
				locationName: locations.name,
				businessDate: collectionReports.businessDate,
				status: collectionReports.status,
				receiptCount: collectionReports.receiptCount,
				cashCentavos: collectionReports.cashCentavos,
				cardCentavos: collectionReports.cardCentavos,
				checkCentavos: collectionReports.checkCentavos,
				totalCentavos: collectionReports.totalCentavos,
				closedAt: collectionReports.closedAt,
				depositedCentavos: deposited.total,
				verifiedByName: verifier.name,
				verifiedAt: collectionReports.verifiedAt,
			})
			.from(collectionReports)
			.innerJoin(collector, eq(collector.id, collectionReports.collectorId))
			.innerJoin(locations, eq(locations.id, collectionReports.locationId))
			.leftJoin(verifier, eq(verifier.id, collectionReports.verifiedBy))
			.leftJoin(deposited, eq(deposited.reportId, collectionReports.id))
			.where(where)
			.orderBy(desc(collectionReports.businessDate), desc(collectionReports.id))
			.limit(limit)
		return rows.map(row => {
			const depositedCentavos = row.depositedCentavos ?? 0
			return {
				...row,
				depositedCentavos,
				undepositedCentavos: row.totalCentavos - depositedCentavos,
			}
		})
	}

	private async detail(id: number, actorId: string | null): Promise<CollectionReportDetail> {
		const [summary] = await this.summaries(eq(collectionReports.id, id), 1)
		if (!summary) throw new ORPCError("NOT_FOUND", { message: NOT_FOUND_MESSAGE })
		const receiptRows = await db
			.select({
				paymentId: payments.id,
				receiptNumber: receipts.receiptNumber,
				referenceNumber: bookings.referenceNumber,
				clientName: receipts.clientName,
				tenderType: payments.tenderType,
				amountCentavos: payments.amountCentavos,
				issuedAt: receipts.issuedAt,
				paymentStatus: payments.status,
			})
			.from(payments)
			.innerJoin(receipts, eq(receipts.paymentId, payments.id))
			.innerJoin(bookings, eq(bookings.id, payments.bookingId))
			.where(eq(payments.collectionReportId, id))
			.orderBy(asc(receipts.receiptNumber))
		const recorder = alias(users, "deposit_recorder")
		const depositRows = await db
			.select({
				id: deposits.id,
				bank: deposits.bank,
				depositedOn: deposits.depositedOn,
				reference: deposits.reference,
				amountCentavos: deposits.amountCentavos,
				recordedByName: recorder.name,
				createdAt: deposits.createdAt,
			})
			.from(deposits)
			.innerJoin(recorder, eq(recorder.id, deposits.recordedBy))
			.where(eq(deposits.collectionReportId, id))
			.orderBy(asc(deposits.depositedOn), asc(deposits.id))
		const receiptsInOrder: CollectionReceipt[] = receiptRows.map(row => ({
			...row,
			tenderType: row.tenderType ?? "cash",
		}))
		return {
			...summary,
			receipts: receiptsInOrder,
			deposits: depositRows,
			collectedByYou: summary.collectorId === actorId,
		}
	}
}
