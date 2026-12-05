import { Injectable } from "@nestjs/common"
import { createHash } from "node:crypto"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, notInArray, sql } from "drizzle-orm"

import type {
	DemoSettlementFile,
	GenerateDemoSettlement,
	ImportSettlementInput,
	ReconciliationReport,
	ReconciliationReportQuery,
	ReconciliationReportRow,
	ResolveSettlementLineInput,
	SettlementBatch,
	SettlementBatchList,
	SettlementBatchSummary,
	SettlementLine,
	SettlementListQuery,
} from "@repo/contracts"
import {
	paymentChannels,
	payments,
	receipts,
	settlementBatches,
	settlementLines,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"

import { reportPeriodBounds } from "../../reports/report-period"
import { isSimulatedProviderCode, ONSITE_PROVIDER_CODE } from "../providers/payment-provider"
import { generateDemoSettlement } from "./demo-settlement-generator"
import { matchSettlement, type ExpectedPayment } from "./settlement-matching"
import { SettlementParseError } from "./settlement-parser"
import { findSettlementParser } from "./settlement-parsers"

const AUDIT_DOMAIN = "payments"
/** Payments no provider settles: taken at the cashier, or carried over from the old system. */
const NOT_SETTLED_BY_PROVIDERS = [ONSITE_PROVIDER_CODE, "legacy"]
/** The longest report range, so one request cannot scan years of payments. */
const MAX_REPORT_DAYS = 93
const DAY_MS = 24 * 60 * 60 * 1000

type BatchRow = typeof settlementBatches.$inferSelect
type LineRow = typeof settlementLines.$inferSelect

/** Postgres refused a duplicate (the one-file-per-provider-and-day index). */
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

/** The Asia/Manila day bounds, or a 400 for a date that does not exist. */
function dayBounds(day: string): { start: Date; end: Date } {
	try {
		return reportPeriodBounds("day", day)
	} catch (error) {
		throw new ORPCError("BAD_REQUEST", {
			message: error instanceof Error ? error.message : "Invalid date",
		})
	}
}

/** When QSPS counts a payment as received: the receipt time, as the sales report does. */
const receivedAt = sql`coalesce(${receipts.issuedAt}, ${payments.createdAt})`
const receivedEpoch = sql`extract(epoch from ${receivedAt})`
/** Stored timestamps are UTC without a zone; Manila is UTC+08:00. */
const receivedDay = sql<string>`to_char(${receivedAt} + interval '8 hours', 'YYYY-MM-DD')`

function toLine(row: LineRow): SettlementLine {
	return {
		id: row.id,
		lineNumber: row.lineNumber,
		providerReference: row.providerReference,
		settledAmountCentavos: row.settledAmountCentavos,
		expectedAmountCentavos: row.expectedAmountCentavos,
		paymentId: row.paymentId,
		channelCode: row.channelCode,
		status: row.status,
		resolution: row.resolution,
		resolutionNote: row.resolutionNote,
		resolvedAt: row.resolvedAt,
		isSimulated: row.isSimulated,
	}
}

function toSummary(row: BatchRow, openCount: number): SettlementBatchSummary {
	return {
		id: row.id,
		providerCode: row.providerCode,
		parserCode: row.parserCode,
		settlementDate: row.settlementDate,
		fileName: row.fileName,
		lineCount: row.lineCount,
		settledTotalCentavos: row.settledTotalCentavos,
		expectedTotalCentavos: row.expectedTotalCentavos,
		matchedCount: row.matchedCount,
		mismatchCount: row.mismatchCount,
		openCount,
		isSimulated: row.isSimulated,
		importedAt: row.importedAt,
	}
}

/**
 * RON-287 (PAY-8, TOR R014): import provider settlement files, match them
 * against QSPS payments, let staff resolve the mismatches, and report
 * expected against settled totals per day and channel.
 *
 * Settlement is per provider account, so it is not narrowed by Scope.
 * "Expected" uses the same rule as the sales report: succeeded or refunded
 * payments, by the day they were received (receipt time, Asia/Manila).
 */
@Injectable()
export class SettlementService {
	constructor(private readonly auditService: AuditService) {}

	/** The payments a provider should have settled for a day. */
	async expectedPayments(providerCode: string, settlementDate: string): Promise<ExpectedPayment[]> {
		const { start, end } = dayBounds(settlementDate)
		const rows = await db
			.select({
				paymentId: payments.id,
				providerReference: payments.providerReference,
				amountCentavos: payments.amountCentavos,
				channelCode: payments.channelCode,
				isSimulated: payments.isSimulated,
			})
			.from(payments)
			.leftJoin(receipts, eq(receipts.paymentId, payments.id))
			.where(
				and(
					eq(payments.providerCode, providerCode),
					inArray(payments.status, ["succeeded", "refunded"]),
					isNotNull(payments.providerReference),
					sql`${receivedEpoch} >= ${start.getTime() / 1000} and ${receivedEpoch} < ${end.getTime() / 1000}`
				)
			)
			.orderBy(asc(payments.id))
		return rows.map(row => ({ ...row, providerReference: row.providerReference ?? "" }))
	}

	/** Parse, match and store one file. The same file for the same provider and day is refused. */
	async import(input: ImportSettlementInput, actorId: string): Promise<SettlementBatch> {
		const parser = findSettlementParser(input.parserCode)
		if (!parser) {
			throw new ORPCError("BAD_REQUEST", { message: `No settlement parser "${input.parserCode}"` })
		}
		if (parser.isSimulated && !env.DEMO_MODE) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Demo settlement files can only be imported while demo mode is on",
			})
		}
		let file
		try {
			file = parser.parse(input.content)
		} catch (error) {
			if (error instanceof SettlementParseError) {
				throw new ORPCError("BAD_REQUEST", { message: error.message })
			}
			throw error
		}
		if (parser.isSimulated && !isSimulatedProviderCode(file.providerCode)) {
			throw new ORPCError("BAD_REQUEST", {
				message: `A demo settlement file cannot be for the real provider "${file.providerCode}"`,
			})
		}
		dayBounds(file.settlementDate)

		const expected = await this.expectedPayments(file.providerCode, file.settlementDate)
		const result = matchSettlement(file.lines, expected)
		const isSimulated = parser.isSimulated || isSimulatedProviderCode(file.providerCode)
		// Lines with no QSPS payment are counted under the provider's channel.
		const [providerChannel] = await db
			.select({ code: paymentChannels.code })
			.from(paymentChannels)
			.where(eq(paymentChannels.providerCode, file.providerCode))
			.orderBy(asc(paymentChannels.code))
			.limit(1)
		const fallbackChannel = providerChannel?.code ?? file.providerCode
		const fileSha256 = createHash("sha256").update(input.content, "utf8").digest("hex")

		try {
			const batchId = await db.transaction(async tx => {
				const [batch] = await tx
					.insert(settlementBatches)
					.values({
						providerCode: file.providerCode,
						parserCode: parser.code,
						settlementDate: file.settlementDate,
						fileName: input.fileName,
						fileSha256,
						lineCount: file.lines.length,
						settledTotalCentavos: result.settledTotalCentavos,
						expectedTotalCentavos: result.expectedTotalCentavos,
						matchedCount: result.matchedCount,
						mismatchCount: result.mismatchCount,
						isSimulated,
						importedBy: actorId,
					})
					.returning({ id: settlementBatches.id })
				if (!batch) throw new Error("The settlement batch was not stored")
				if (result.lines.length) {
					await tx.insert(settlementLines).values(
						result.lines.map(line => ({
							batchId: batch.id,
							lineNumber: line.lineNumber,
							providerReference: line.providerReference,
							settledAmountCentavos: line.settledAmountCentavos,
							expectedAmountCentavos: line.expectedAmountCentavos,
							paymentId: line.paymentId,
							channelCode: line.channelCode ?? fallbackChannel,
							status: line.status,
							isSimulated,
						}))
					)
				}
				await this.auditService.record(
					{
						domain: AUDIT_DOMAIN,
						action: "settlement.import",
						actorId,
						targetType: "settlement_batch",
						targetId: String(batch.id),
						newValue: {
							providerCode: file.providerCode,
							settlementDate: file.settlementDate,
							parserCode: parser.code,
							fileName: input.fileName,
							fileSha256,
							lineCount: file.lines.length,
							matchedCount: result.matchedCount,
							mismatchCount: result.mismatchCount,
							settledTotalCentavos: result.settledTotalCentavos,
							expectedTotalCentavos: result.expectedTotalCentavos,
							isSimulated,
						},
					},
					tx
				)
				return batch.id
			})
			return this.get(batchId)
		} catch (error) {
			if (isUniqueViolation(error)) {
				throw new ORPCError("CONFLICT", {
					message: "This settlement file was already imported for that provider and day",
				})
			}
			throw error
		}
	}

	async list(query: SettlementListQuery): Promise<SettlementBatchList> {
		const rows = await db
			.select()
			.from(settlementBatches)
			.where(
				and(
					query.providerCode ? eq(settlementBatches.providerCode, query.providerCode) : undefined,
					query.dateFrom ? gte(settlementBatches.settlementDate, query.dateFrom) : undefined,
					query.dateTo ? lte(settlementBatches.settlementDate, query.dateTo) : undefined
				)
			)
			.orderBy(desc(settlementBatches.settlementDate), desc(settlementBatches.id))
			.limit(200)
		const open = await this.openCounts(rows.map(row => row.id))
		return { batches: rows.map(row => toSummary(row, open.get(row.id) ?? 0)) }
	}

	async get(batchId: number): Promise<SettlementBatch> {
		const [batch] = await db
			.select()
			.from(settlementBatches)
			.where(eq(settlementBatches.id, batchId))
			.limit(1)
		if (!batch) throw new ORPCError("NOT_FOUND", { message: "Settlement batch not found" })
		const lines = await db
			.select()
			.from(settlementLines)
			.where(eq(settlementLines.batchId, batchId))
			.orderBy(sql`${settlementLines.lineNumber} asc nulls last`, asc(settlementLines.id))
		const openCount = lines.filter(line => line.status !== "matched" && !line.resolution).length
		return { ...toSummary(batch, openCount), lines: lines.map(toLine) }
	}

	/** Close one mismatch, once. Audited with the line before and after. */
	async resolveLine(input: ResolveSettlementLineInput, actorId: string): Promise<SettlementLine> {
		return db.transaction(async tx => {
			const [current] = await tx
				.select()
				.from(settlementLines)
				.where(eq(settlementLines.id, input.lineId))
				.for("update")
			if (!current) throw new ORPCError("NOT_FOUND", { message: "Settlement line not found" })
			if (current.status === "matched") {
				throw new ORPCError("CONFLICT", { message: "A matched line has nothing to resolve" })
			}
			if (current.resolution) {
				throw new ORPCError("CONFLICT", { message: "This line was already resolved" })
			}
			const [updated] = await tx
				.update(settlementLines)
				.set({
					resolution: input.resolution,
					resolutionNote: input.note,
					resolvedBy: actorId,
					resolvedAt: new Date(),
				})
				.where(eq(settlementLines.id, input.lineId))
				.returning()
			if (!updated) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The line could not be resolved" })
			}
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN,
					action: "settlement.line.resolve",
					actorId,
					targetType: "settlement_line",
					targetId: String(updated.id),
					oldValue: { status: current.status, resolution: null },
					newValue: {
						batchId: updated.batchId,
						providerReference: updated.providerReference,
						status: updated.status,
						resolution: updated.resolution,
						note: updated.resolutionNote,
					},
				},
				tx
			)
			return toLine(updated)
		})
	}

	/**
	 * Per day and channel: expected (QSPS) against settled (the newest
	 * imported file for each provider and day).
	 */
	async report(query: ReconciliationReportQuery): Promise<ReconciliationReport> {
		const { start } = dayBounds(query.dateFrom)
		const { end } = dayBounds(query.dateTo)
		if (end <= start) {
			throw new ORPCError("BAD_REQUEST", { message: "The end date is before the start date" })
		}
		if (end.getTime() - start.getTime() > MAX_REPORT_DAYS * DAY_MS) {
			throw new ORPCError("BAD_REQUEST", {
				message: `Choose at most ${MAX_REPORT_DAYS} days`,
			})
		}

		const expectedRows = await db
			.select({
				day: receivedDay,
				channelCode: payments.channelCode,
				providerCode: payments.providerCode,
				count: sql<number>`count(*)::int`,
				total: sql<number>`coalesce(sum(${payments.amountCentavos}), 0)::int`,
				isSimulated: sql<boolean>`bool_or(${payments.isSimulated})`,
			})
			.from(payments)
			.leftJoin(receipts, eq(receipts.paymentId, payments.id))
			.where(
				and(
					inArray(payments.status, ["succeeded", "refunded"]),
					notInArray(payments.providerCode, NOT_SETTLED_BY_PROVIDERS),
					sql`${receivedEpoch} >= ${start.getTime() / 1000} and ${receivedEpoch} < ${end.getTime() / 1000}`
				)
			)
			.groupBy(receivedDay, payments.channelCode, payments.providerCode)

		// The newest batch for each provider and day in range.
		const batches = await db
			.selectDistinctOn([settlementBatches.providerCode, settlementBatches.settlementDate])
			.from(settlementBatches)
			.where(
				and(
					gte(settlementBatches.settlementDate, query.dateFrom),
					lte(settlementBatches.settlementDate, query.dateTo)
				)
			)
			.orderBy(
				settlementBatches.providerCode,
				settlementBatches.settlementDate,
				desc(settlementBatches.id)
			)
		const batchById = new Map(batches.map(batch => [batch.id, batch]))
		const lineRows = batchById.size
			? await db
					.select({
						batchId: settlementLines.batchId,
						channelCode: settlementLines.channelCode,
						status: settlementLines.status,
						settledAmountCentavos: settlementLines.settledAmountCentavos,
						resolution: settlementLines.resolution,
					})
					.from(settlementLines)
					.where(inArray(settlementLines.batchId, [...batchById.keys()]))
			: []

		const rows = new Map<string, ReconciliationReportRow>()
		const row = (date: string, providerCode: string, channelCode: string) => {
			const key = `${date}|${providerCode}|${channelCode}`
			let entry = rows.get(key)
			if (!entry) {
				entry = {
					date,
					channelCode,
					providerCode,
					expectedCount: 0,
					expectedTotalCentavos: 0,
					settledCount: null,
					settledTotalCentavos: null,
					differenceCentavos: null,
					mismatchCount: 0,
					openCount: 0,
					isSimulated: false,
				}
				rows.set(key, entry)
			}
			return entry
		}

		for (const expected of expectedRows) {
			const entry = row(expected.day, expected.providerCode, expected.channelCode)
			entry.expectedCount += expected.count
			entry.expectedTotalCentavos += expected.total
			entry.isSimulated ||= expected.isSimulated
		}
		const settledDays = new Set<string>()
		for (const batch of batches) settledDays.add(`${batch.settlementDate}|${batch.providerCode}`)
		for (const line of lineRows) {
			const batch = batchById.get(line.batchId)
			if (!batch) continue
			const entry = row(
				batch.settlementDate,
				batch.providerCode,
				line.channelCode ?? batch.providerCode
			)
			entry.isSimulated ||= batch.isSimulated
			if (line.settledAmountCentavos !== null) {
				entry.settledCount = (entry.settledCount ?? 0) + 1
				entry.settledTotalCentavos = (entry.settledTotalCentavos ?? 0) + line.settledAmountCentavos
			}
			if (line.status !== "matched") {
				entry.mismatchCount += 1
				if (!line.resolution) entry.openCount += 1
			}
		}
		for (const entry of rows.values()) {
			if (settledDays.has(`${entry.date}|${entry.providerCode}`)) {
				entry.settledCount ??= 0
				entry.settledTotalCentavos ??= 0
				entry.differenceCentavos = entry.settledTotalCentavos - entry.expectedTotalCentavos
			}
		}

		return {
			rows: [...rows.values()].sort(
				(a, b) =>
					a.date.localeCompare(b.date) ||
					a.channelCode.localeCompare(b.channelCode) ||
					a.providerCode.localeCompare(b.providerCode)
			),
		}
	}

	/** Demo only: the settlement file a demo gateway would send. 404 with demo mode off. */
	async generateDemo(input: GenerateDemoSettlement): Promise<DemoSettlementFile> {
		if (!env.DEMO_MODE) throw new ORPCError("NOT_FOUND", { message: "Not found" })
		if (!isSimulatedProviderCode(input.providerCode)) {
			throw new ORPCError("BAD_REQUEST", {
				message: `"${input.providerCode}" is not a demo provider`,
			})
		}
		const expected = await this.expectedPayments(input.providerCode, input.settlementDate)
		return generateDemoSettlement(
			input,
			expected.filter(payment => payment.isSimulated)
		)
	}

	private async openCounts(batchIds: number[]): Promise<Map<number, number>> {
		if (!batchIds.length) return new Map()
		const rows = await db
			.select({
				batchId: settlementLines.batchId,
				open: sql<number>`count(*) filter (where ${settlementLines.status} <> 'matched' and ${settlementLines.resolution} is null)::int`,
			})
			.from(settlementLines)
			.where(inArray(settlementLines.batchId, batchIds))
			.groupBy(settlementLines.batchId)
		return new Map(rows.map(row => [row.batchId, row.open]))
	}
}
