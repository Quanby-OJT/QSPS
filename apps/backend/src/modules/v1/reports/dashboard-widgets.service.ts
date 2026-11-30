import { Injectable } from "@nestjs/common"
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm"

import type {
	DashboardComponentId,
	DashboardWidgetQuery,
	DashboardWidgetResponse,
} from "@repo/contracts"
import { bookingItems, bookings, payments, receipts, services } from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { scopeCondition, type ResolvedScope } from "@/common/scope/scope-match"

import { OperationsReportsService } from "./operations-reports.service"
import { reportPeriodBounds } from "./report-period"
import { ReportsService } from "./reports.service"

type Point = { label: string; value: number }

@Injectable()
export class DashboardWidgetsService {
	constructor(
		private readonly reports: ReportsService,
		private readonly operations: OperationsReportsService
	) {}

	async get(input: DashboardWidgetQuery, scope: ResolvedScope): Promise<DashboardWidgetResponse> {
		const { period, date, components } = input
		const { start, end } = reportPeriodBounds(period, date)
		const operationsQuery = { period, date, groupBy: "slot" as const }

		const itemScope = scopeCondition(scope, {
			locationId: bookingItems.locationId,
			serviceCategoryId: services.serviceCategoryId,
		})
		const visibleBookingIds = db
			.select({ id: bookingItems.bookingId })
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.where(itemScope)

		let financialReport: ReturnType<ReportsService["dashboard"]> | undefined
		const financial = () => (financialReport ??= this.reports.dashboard(period, date, scope))

		let scheduleReport: ReturnType<OperationsReportsService["scheduleRows"]> | undefined
		const schedule = () =>
			(scheduleReport ??= this.operations.scheduleRows(
				{ ...operationsQuery, kind: "schedule" },
				scope
			))

		const queries = {
			"applicants": async () =>
				(await financial()).locations.map(row => ({
					label: row.locationName,
					value: row.applicants,
				})),

			"collections": async () =>
				(await financial()).locations.map(row => ({
					label: row.locationName,
					value: row.collectionsCentavos,
				})),

			"bookings-by-status": async () =>
				db
					.select({
						label: sql<string>`upper(left(${bookings.status}::text, 1)) || replace(substr(${bookings.status}::text, 2), '_', ' ')`,
						value: sql<number>`count(*)`.mapWith(Number),
					})
					.from(bookings)
					.where(
						and(
							gte(bookings.createdAt, start),
							lt(bookings.createdAt, end),
							inArray(bookings.id, visibleBookingIds)
						)
					)
					.groupBy(bookings.status)
					.orderBy(asc(bookings.status)),

			"no-show-rate": async () => {
				let attended = 0
				let noShow = 0

				for (const row of await schedule()) {
					attended += row.attended
					noShow += row.noShow
				}

				const measured = attended + noShow
				return measured === 0 ? [] : [{ label: "No-show rate", value: (100 * noShow) / measured }]
			},

			"payment-channel-mix": async () =>
				db
					.select({
						label: payments.channelCode,
						value: sql<number>`count(*)`.mapWith(Number),
					})
					.from(payments)
					.innerJoin(receipts, eq(receipts.paymentId, payments.id))
					.where(
						and(
							eq(payments.status, "succeeded"),
							gte(receipts.issuedAt, start),
							lt(receipts.issuedAt, end),
							inArray(payments.bookingId, visibleBookingIds)
						)
					)
					.groupBy(payments.channelCode)
					.orderBy(asc(payments.channelCode)),

			"vaccinations-by-vaccine": async () =>
				this.operations.vaccinationsByVaccine({ ...operationsQuery, kind: "vaccinations" }, scope),

			"documents-by-type": async () => {
				const totals = new Map<string, number>()

				for (const row of await this.operations.documentRows(
					{ ...operationsQuery, kind: "documents" },
					scope
				)) {
					totals.set(row.type, (totals.get(row.type) ?? 0) + row.total)
				}

				return [...totals]
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([label, value]) => ({ label, value }))
			},

			"slot-utilisation": async () => {
				let capacity = 0
				let booked = 0

				for (const row of await schedule()) {
					capacity += row.capacity
					booked += row.booked
				}

				return capacity === 0
					? []
					: [
							{ label: "Booked", value: booked },
							{ label: "Available", value: Math.max(0, capacity - booked) },
						]
			},

			"pending-approvals": async () => {
				const [bookingTotals, itemTotals] = await Promise.all([
					db
						.select({ value: sql<number>`count(*)`.mapWith(Number) })
						.from(bookings)
						.where(
							and(
								eq(bookings.status, "pending_approval"),
								gte(bookings.createdAt, start),
								lt(bookings.createdAt, end),
								inArray(bookings.id, visibleBookingIds)
							)
						),
					db
						.select({ value: sql<number>`count(*)`.mapWith(Number) })
						.from(bookingItems)
						.innerJoin(services, eq(services.id, bookingItems.serviceId))
						.where(
							and(
								eq(bookingItems.status, "pending_head_approval"),
								gte(bookingItems.createdAt, start),
								lt(bookingItems.createdAt, end),
								itemScope
							)
						),
				])

				return [
					{ label: "Bookings awaiting approval", value: bookingTotals[0]?.value ?? 0 },
					{ label: "Items awaiting head approval", value: itemTotals[0]?.value ?? 0 },
				]
			},
		} satisfies Record<DashboardComponentId, () => Promise<Point[]>>

		const widgets = await Promise.all(
			components.map(async component => ({ component, points: await queries[component]() }))
		)
		return { widgets }
	}
}
