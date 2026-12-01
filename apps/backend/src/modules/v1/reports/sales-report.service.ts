import { Injectable } from "@nestjs/common"
import { and, asc, eq, exists, gte, ilike, inArray, isNull, lt, or, sql } from "drizzle-orm"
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

import { reportPeriodBounds } from "./report-period"
import { salesRow, SalesTotals } from "./sales-report-rules"

const pageSize = 50
const batchSize = 250
const snapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const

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
					? totals.net.count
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

	private async *rows(
		tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
		filters: SalesReportFilters,
		scope: ResolvedScope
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
		const settled = (kind: "refund" | "forfeiture") =>
			exists(
				tx
					.select({ id: refundRequests.id })
					.from(refundRequests)
					.where(
						and(
							eq(refundRequests.bookingId, bookings.id),
							or(isNull(refundRequests.paymentId), eq(refundRequests.paymentId, payments.id)),
							eq(refundRequests.status, "settled"),
							eq(refundRequests.kind, kind)
						)
					)
			).mapWith(Boolean)
		const cashierName = filters.cashier?.replace(/[\\%_]/g, value => `\\${value}`)
		// Payments are read in report-date order (receipt date, else recorded date), keyed so batches never skip or repeat.
		const receivedAt = sql`coalesce(${receipts.issuedAt}, ${payments.createdAt})`
		let last: { key: string; id: number } | null = null

		while (true) {
			const batch = await tx
				.select({
					paymentId: payments.id,
					sortKey: sql<string>`extract(epoch from ${receivedAt})::text`,
					bookingId: bookings.id,
					referenceNumber: bookings.referenceNumber,
					client: sql<string>`coalesce(${receipts.clientName}, ${client.name})`,
					cashier: cashier.name,
					channel: sql<string>`coalesce(${paymentChannels.name}, upper(left(${payments.channelCode}, 1)) || substr(${payments.channelCode}, 2))`,
					totalCentavos: payments.amountCentavos,
					convenienceFeeCentavos: payments.convenienceFeeCentavos,
					paymentStatus: payments.status,
					bookingStatus: bookings.status,
					// MIG-3: an old-system payment has no QSPS receipt; show its old reference.
					receiptNumber: sql<
						string | null
					>`coalesce(${receipts.receiptNumber}, case when ${payments.providerCode} = 'legacy' then ${payments.providerReference} end)`,
					issuedAt: receipts.issuedAt,
					createdAt: payments.createdAt,
					settledRefund: settled("refund"),
					settledForfeiture: settled("forfeiture"),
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
							: sql`(extract(epoch from ${receivedAt}), ${payments.id}) > (${last.key}::numeric, ${last.id})`,
						inArray(payments.status, ["succeeded", "refunded"]),
						or(
							and(gte(receipts.issuedAt, start), lt(receipts.issuedAt, end)),
							and(isNull(receipts.id), gte(payments.createdAt, start), lt(payments.createdAt, end))
						),
						filters.channel === undefined ? undefined : eq(payments.channelCode, filters.channel),
						cashierName === undefined ? undefined : ilike(cashier.name, `%${cashierName}%`),
						visibleItem
					)
				)
				.orderBy(asc(receivedAt), asc(payments.id))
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
				const {
					issuedAt,
					createdAt,
					paymentStatus,
					bookingStatus,
					settledRefund,
					settledForfeiture,
					...payment
				} = entry
				const row = salesRow(
					{
						...payment,
						receivedAt: (issuedAt ?? createdAt).toISOString(),
						refunded: paymentStatus === "refunded" || bookingStatus === "refunded" || settledRefund,
						forfeited: bookingStatus === "forfeited" || settledForfeiture,
					},
					byBooking.get(payment.bookingId) ?? [],
					filters,
					scope
				)
				if (row) yield row
			}
			if (batch.length < batchSize) return
		}
	}
}
