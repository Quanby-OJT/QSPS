import { Injectable } from "@nestjs/common"
import { and, asc, eq, exists, ilike, inArray, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type {
	SalesReport,
	SalesReportFilters,
	SalesReportQuery,
	SalesReportRow,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	paymentChannels,
	payments,
	receipts,
	refundRequests,
	services,
	users,
} from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { scopeCondition, type ResolvedScope } from "@/common/scope/scope-match"

import { transactionNumberOf } from "../payments/transaction-number"
import { reportPeriodBounds } from "./report-period"
import { salesRow, SalesTotals } from "./sales-report-rules"

const pageSize = 50
const batchSize = 250
const snapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Part = "collections" | "adjustments"

@Injectable()
export class SalesReportService {
	async run(query: SalesReportQuery, scope: ResolvedScope): Promise<SalesReport> {
		return this.withRows(query, scope, async rows => {
			const totals = new SalesTotals()
			const collections: SalesReportRow[] = []
			const adjustments: SalesReportRow[] = []

			for await (const row of rows) {
				totals.add(row)
				const collection = row.section === "collection"
				const count = collection
					? totals.collected.count
					: totals.refunds.count + totals.forfeitures.count
				const offset = ((collection ? query.collectionsPage : query.adjustmentsPage) - 1) * pageSize
				if (count > offset && count <= offset + pageSize) {
					;(collection ? collections : adjustments).push(row)
				}
			}

			return {
				collections,
				adjustments,
				pageSize,
				collected: totals.collected,
				net: totals.net,
				refunds: totals.refunds,
				forfeitures: totals.forfeitures,
				channelSubtotals: totals.channelSubtotals,
			}
		})
	}

	withRows<T>(
		filters: SalesReportFilters,
		scope: ResolvedScope,
		consume: (rows: AsyncIterable<SalesReportRow>) => Promise<T>
	): Promise<T> {
		return db.transaction(
			tx =>
				consume({
					[Symbol.asyncIterator]: () => this.rows(tx, filters, scope),
				}),
			snapshot
		)
	}

	/** RPT-2 (Sir Sean, 1 Dec 2026): collections by the date received, then refunds and forfeitures by the date settled. */
	private async *rows(
		tx: Tx,
		filters: SalesReportFilters,
		scope: ResolvedScope
	): AsyncGenerator<SalesReportRow> {
		yield* this.part(tx, filters, scope, "collections")
		yield* this.part(tx, filters, scope, "adjustments")
	}

	private async *part(
		tx: Tx,
		filters: SalesReportFilters,
		scope: ResolvedScope,
		part: Part
	): AsyncGenerator<SalesReportRow> {
		const { start } = reportPeriodBounds("day", filters.dateFrom)
		const { end } = reportPeriodBounds("day", filters.dateTo)
		const client = alias(users, "sales_client")
		const cashier = alias(users, "sales_cashier")
		const visibleItem = exists(
			tx
				.select({ id: bookingItems.id })
				.from(bookingItems)
				.innerJoin(services, eq(services.id, bookingItems.serviceId))
				.where(
					and(
						eq(bookingItems.bookingId, bookings.id),
						scopeCondition(scope, {
							locationId: bookingItems.locationId,
							serviceCategoryId: services.serviceCategoryId,
						}),
						filters.locationId === undefined
							? undefined
							: eq(bookingItems.locationId, filters.locationId),
						filters.serviceCategoryId === undefined
							? undefined
							: eq(services.serviceCategoryId, filters.serviceCategoryId)
					)
				)
		)
		const cashierName = filters.cashier?.replace(/[\\%_]/g, value => `\\${value}`)
		const receivedAt = sql`coalesce(${receipts.issuedAt}, ${payments.createdAt})`
		// The request that ended this payment: a settled refund, or an approved forfeiture
		// (a forfeiture has nothing to settle). A refund wins if both apply.
		const request = (value: SQL) =>
			sql`(select ${value} from ${refundRequests} where ${refundRequests.bookingId} = ${bookings.id} and (${refundRequests.paymentId} is null or ${refundRequests.paymentId} = ${payments.id}) and ((${refundRequests.kind} = 'refund' and ${refundRequests.status} = 'settled') or (${refundRequests.kind} = 'forfeiture' and ${refundRequests.status} in ('approved', 'settled'))) order by (${refundRequests.kind} = 'refund') desc, ${refundRequests.id} desc limit 1)`
		const ended = sql`(${payments.status} = 'refunded' or ${bookings.status} in ('refunded', 'forfeited'))`
		// Without a request (old-system history, MIG-3) the settle date is unknown, so the
		// adjustment stays in the payment's own period.
		const adjustedAt = sql`coalesce(${request(sql`coalesce(${refundRequests.settledAt}, ${refundRequests.decidedAt})`)}, case when ${ended} then ${receivedAt} end)`
		const adjustedKind = sql<
			string | null
		>`coalesce(${request(sql`${refundRequests.kind}`)}, case when ${payments.status} = 'refunded' or ${bookings.status} = 'refunded' then 'refund' when ${bookings.status} = 'forfeited' then 'forfeiture' end)`
		const reportAt = part === "collections" ? receivedAt : adjustedAt
		// Compared as epoch seconds, since timestamps are stored in UTC without a zone.
		const epoch = sql`extract(epoch from ${reportAt})`
		const inRange = sql`${epoch} >= ${start.getTime() / 1000} and ${epoch} < ${end.getTime() / 1000}`
		const utc = (value: SQL) =>
			sql<string | null>`to_char(${value}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
		let last: { key: string; id: number } | null = null

		while (true) {
			const batch = await tx
				.select({
					paymentId: payments.id,
					sortKey: sql<string>`${epoch}::text`,
					bookingId: bookings.id,
					referenceNumber: bookings.referenceNumber,
					client: sql<string>`coalesce(${receipts.clientName}, ${client.name})`,
					cashier: cashier.name,
					channel: sql<string>`coalesce(${paymentChannels.name}, upper(left(${payments.channelCode}, 1)) || substr(${payments.channelCode}, 2))`,
					totalCentavos: payments.amountCentavos,
					convenienceFeeCentavos: payments.convenienceFeeCentavos,
					// MIG-3: an old-system payment has no QSPS receipt; show its old reference.
					receiptNumber: sql<
						string | null
					>`coalesce(${receipts.receiptNumber}, case when ${payments.providerCode} = 'legacy' then ${payments.providerReference} end)`,
					issuedAt: receipts.issuedAt,
					createdAt: payments.createdAt,
					providerCode: payments.providerCode,
					providerReference: payments.providerReference,
					isSimulated: payments.isSimulated,
					adjustedKind,
					adjustedAt: utc(adjustedAt),
				})
				.from(payments)
				.innerJoin(bookings, eq(bookings.id, payments.bookingId))
				.innerJoin(client, eq(client.id, bookings.clientId))
				.leftJoin(cashier, eq(cashier.id, payments.collectedBy))
				.leftJoin(receipts, eq(receipts.paymentId, payments.id))
				.leftJoin(paymentChannels, eq(paymentChannels.code, payments.channelCode))
				.where(
					and(
						last === null
							? undefined
							: sql`(${epoch}, ${payments.id}) > (${last.key}::numeric, ${last.id})`,
						inArray(payments.status, ["succeeded", "refunded"]),
						inRange,
						part === "adjustments" ? sql`${adjustedKind} is not null` : undefined,
						filters.channel === undefined ? undefined : eq(payments.channelCode, filters.channel),
						// RON-290: reports can leave simulated (demo) payments out, or show only them.
						filters.simulated === "exclude"
							? eq(payments.isSimulated, false)
							: filters.simulated === "only"
								? eq(payments.isSimulated, true)
								: undefined,
						cashierName === undefined ? undefined : ilike(cashier.name, `%${cashierName}%`),
						visibleItem
					)
				)
				.orderBy(asc(reportAt), asc(payments.id))
				.limit(batchSize)

			const final = batch.at(-1)
			if (!final) return
			last = { key: final.sortKey, id: final.paymentId }
			const items = await tx
				.select({
					bookingId: bookingItems.bookingId,
					itemId: bookingItems.id,
					locationId: bookingItems.locationId,
					serviceCategoryId: services.serviceCategoryId,
					feeCentavos: bookingItems.feeCentavos,
					serviceName: services.name,
				})
				.from(bookingItems)
				.innerJoin(services, eq(services.id, bookingItems.serviceId))
				.where(inArray(bookingItems.bookingId, [...new Set(batch.map(row => row.bookingId))]))
				.orderBy(asc(bookingItems.id))
			const byBooking = new Map<number, typeof items>()
			for (const item of items) {
				const group = byBooking.get(item.bookingId)
				if (group) group.push(item)
				else byBooking.set(item.bookingId, [item])
			}

			for (const entry of batch) {
				const row = salesRow(
					{
						paymentId: entry.paymentId,
						bookingId: entry.bookingId,
						referenceNumber: entry.referenceNumber,
						client: entry.client,
						cashier: entry.cashier,
						channel: entry.channel,
						totalCentavos: entry.totalCentavos,
						convenienceFeeCentavos: entry.convenienceFeeCentavos,
						receiptNumber: entry.receiptNumber,
						// MIG-3 legacy payments already show their old reference as the receipt number.
						transactionNumber: entry.providerCode === "legacy" ? null : transactionNumberOf(entry),
						isSimulated: entry.isSimulated,
						receivedAt: (entry.issuedAt ?? entry.createdAt).toISOString(),
						adjustedAt: part === "collections" ? null : entry.adjustedAt,
						section:
							part === "collections"
								? "collection"
								: entry.adjustedKind === "forfeiture"
									? "forfeiture"
									: "refund",
					},
					byBooking.get(entry.bookingId) ?? [],
					filters,
					scope
				)
				if (row) yield row
			}
			if (batch.length < batchSize) return
		}
	}
}
