import { Injectable } from "@nestjs/common"
import { and, asc, eq, gte, lt, notExists, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type {
	OperationsReport,
	OperationsReportExport,
	OperationsReportQuery,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	documents,
	locations,
	scheduleSlots,
	services,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { ExportService } from "@/common/export/export.service"
import { scopeCondition, type ResolvedScope } from "@/common/scope/scope-match"
import { manilaDateOf } from "@/modules/v1/schedules/manila-time"

import { scheduleDailyTotals } from "./operations-report-rules"
import { reportPeriodBounds } from "./report-period"

type Cell = string | number

function makeReport<Row extends Record<string, Cell>>(
	title: string,
	columns: readonly (readonly [keyof Row, string])[],
	rows: Row[]
): OperationsReport {
	return {
		title,
		columns: columns.map(([, label]) => label),
		rows: rows.map(row => columns.map(([key]) => row[key])),
	}
}

const scheduleColumns = [
	["location", "Location"],
	["service", "Service"],
	["capacity", "Capacity"],
	["booked", "Booked"],
	["attended", "Attended"],
	["noShow", "No-show"],
	["cancelled", "Cancelled"],
] as const

const manilaDateTime = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

const vaccine = sql<string>`coalesce(nullif(${documents.payload}->>'vaccine', ''), ${services.name})`

@Injectable()
export class OperationsReportsService {
	constructor(
		private readonly exporter: ExportService,
		private readonly audit: AuditService
	) {}

	run(input: OperationsReportQuery, scope: ResolvedScope): Promise<OperationsReport> {
		switch (input.kind) {
			case "schedule":
				return this.schedule(input, scope)
			case "vaccinations":
				return this.vaccinations(input, scope)
			case "documents":
				return this.documentsIssued(input, scope)
		}
	}

	async export(input: OperationsReportExport, scope: ResolvedScope, actorId: string | null) {
		const { format, ...query } = input
		const report = await this.run(query, scope)

		const columns = report.columns.map((header, index) => ({
			key: `column${index}`,
			header,
		}))
		const rows = report.rows.map(row =>
			Object.fromEntries(row.map((cell, index) => [`column${index}`, cell]))
		)

		const file = await this.exporter.exportTable({
			format,
			fileBaseName: `qsps-${query.kind}-${query.period}-${query.date}`,
			title: `${report.title} (${query.period} of ${query.date}, Asia/Manila)`,
			columns,
			rows,
		})

		await this.audit.record({
			domain: "reports",
			action: "operations.export",
			actorId,
			targetType: "operations_report",
			newValue: { ...query, format, rowCount: rows.length },
		})

		return {
			fileName: file.fileName,
			mimeType: file.mimeType,
			contentBase64: file.buffer.toString("base64"),
			rowCount: rows.length,
		}
	}

	async scheduleRows(input: OperationsReportQuery, scope: ResolvedScope) {
		const { start, end } = reportPeriodBounds(input.period, input.date)

		const rows = await db
			.select({
				slotId: scheduleSlots.id,
				startsAt: scheduleSlots.startsAt,
				endsAt: scheduleSlots.endsAt,
				locationId: scheduleSlots.locationId,
				serviceId: scheduleSlots.serviceId,
				location: locations.name,
				service: services.name,
				capacity: scheduleSlots.capacity,
				booked: scheduleSlots.bookedCount,
				attended: sql<number>`count(${bookingItems.id}) filter (
					where ${bookingItems.status} in (
						'checked_in', 'in_assessment', 'returned', 'cleared',
						'pending_head_approval', 'issued', 'rejected'
					)
				)`.mapWith(Number),
				noShow: sql<number>`count(${bookingItems.id}) filter (
					where ${bookingItems.status} = 'no_show'
						or (${bookings.status} = 'cancelled' and ${bookings.cancelReason} = 'no_show')
				)`.mapWith(Number),
				cancelled: sql<number>`count(${bookingItems.id}) filter (
					where ${bookings.status} = 'cancelled'
						and ${bookings.cancelReason} is distinct from 'no_show'
				)`.mapWith(Number),
			})
			.from(scheduleSlots)
			.innerJoin(locations, eq(locations.id, scheduleSlots.locationId))
			.innerJoin(services, eq(services.id, scheduleSlots.serviceId))
			.leftJoin(bookingItems, eq(bookingItems.scheduleSlotId, scheduleSlots.id))
			.leftJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.where(
				and(
					gte(scheduleSlots.startsAt, start),
					lt(scheduleSlots.startsAt, end),
					scopeCondition(scope, {
						locationId: scheduleSlots.locationId,
						serviceCategoryId: services.serviceCategoryId,
					}),
					input.locationId === undefined
						? undefined
						: eq(scheduleSlots.locationId, input.locationId),
					input.serviceCategoryId === undefined
						? undefined
						: eq(services.serviceCategoryId, input.serviceCategoryId)
				)
			)
			.groupBy(scheduleSlots.id, locations.id, services.id)
			.orderBy(asc(scheduleSlots.startsAt), asc(scheduleSlots.id))

		return rows
	}

	private async schedule(input: OperationsReportQuery, scope: ResolvedScope) {
		const rows = await this.scheduleRows(input, scope)

		if (input.groupBy === "slot") {
			return makeReport(
				"Schedule utilization",
				[["starts", "Starts (Manila)"], ["ends", "Ends (Manila)"], ...scheduleColumns],
				rows.map(
					({
						startsAt,
						endsAt,
						location,
						service,
						capacity,
						booked,
						attended,
						noShow,
						cancelled,
					}) => ({
						starts: manilaDateTime.format(startsAt),
						ends: manilaDateTime.format(endsAt),
						location,
						service,
						capacity,
						booked,
						attended,
						noShow,
						cancelled,
					})
				)
			)
		}

		const daily = scheduleDailyTotals(rows, manilaDateOf)

		return makeReport(
			"Schedule utilization by day",
			[["date", "Date (Manila)"], ...scheduleColumns],
			daily
		)
	}

	private vaccinationFilter(input: OperationsReportQuery, scope: ResolvedScope) {
		const { start, end } = reportPeriodBounds(input.period, input.date)
		const previous = alias(documents, "previous_vaccination_document")

		return and(
			eq(documents.documentType, "icv-record"),
			eq(documents.source, "qsps"),
			gte(documents.issuedAt, start),
			lt(documents.issuedAt, end),
			notExists(
				db.select({ id: previous.id }).from(previous).where(eq(previous.supersededBy, documents.id))
			),
			scopeCondition(scope, {
				locationId: documents.issuingLocationId,
				serviceCategoryId: services.serviceCategoryId,
			}),
			input.locationId === undefined
				? undefined
				: eq(documents.issuingLocationId, input.locationId),
			input.serviceCategoryId === undefined
				? undefined
				: eq(services.serviceCategoryId, input.serviceCategoryId)
		)
	}

	vaccinationsByVaccine(input: OperationsReportQuery, scope: ResolvedScope) {
		return db
			.select({
				label: vaccine,
				value: sql<number>`count(distinct ${bookings.clientId})`.mapWith(Number),
			})
			.from(documents)
			.innerJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.where(this.vaccinationFilter(input, scope))
			.groupBy(vaccine)
			.orderBy(asc(vaccine))
	}

	private async vaccinations(input: OperationsReportQuery, scope: ResolvedScope) {
		const sex = sql<string>`coalesce(nullif(trim(${documents.payload}->'holder'->>'sex'), ''), 'Unknown')`
		const nationality = sql<string>`coalesce(nullif(trim(${documents.payload}->'holder'->>'nationality'), ''), 'Unknown')`
		const years = sql`extract(year from age(
			(${documents.issuedAt} + interval '8 hours')::date,
			nullif(${documents.payload}->'holder'->>'birthDate', '')::date
		))`
		const ageGroup = sql<string>`case
			when ${years} is null or ${years} < 0 then 'Unknown'
			when ${years} < 18 then '0-17'
			when ${years} < 30 then '18-29'
			when ${years} < 45 then '30-44'
			when ${years} < 60 then '45-59'
			else '60+'
		end`

		const rows = await db
			.select({
				location: locations.name,
				vaccine,
				sex,
				ageGroup,
				nationality,
				people: sql<number>`count(distinct ${bookings.clientId})`.mapWith(Number),
			})
			.from(documents)
			.innerJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, documents.issuingLocationId))
			.where(this.vaccinationFilter(input, scope))
			.groupBy(locations.id, vaccine, sex, ageGroup, nationality)
			.orderBy(
				asc(locations.name),
				asc(locations.id),
				asc(vaccine),
				asc(sex),
				asc(ageGroup),
				asc(nationality)
			)

		return makeReport(
			"Vaccinations",
			[
				["location", "Location"],
				["vaccine", "Vaccine"],
				["sex", "Sex"],
				["ageGroup", "Age group"],
				["nationality", "Nationality"],
				["people", "People vaccinated"],
			],
			rows
		)
	}

	async documentRows(input: OperationsReportQuery, scope: ResolvedScope) {
		const { start, end } = reportPeriodBounds(input.period, input.date)
		const status = sql<string>`case
			when ${documents.status} = 'valid'
				and ${documents.validUntil} < (now() at time zone 'Asia/Manila')::date
			then 'expired'
			else ${documents.status}
		end`

		const rows = await db
			.select({
				location: locations.name,
				type: documents.documentType,
				status,
				total: sql<number>`count(*)`.mapWith(Number),
			})
			.from(documents)
			.innerJoin(locations, eq(locations.id, documents.issuingLocationId))
			.leftJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.leftJoin(services, eq(services.id, bookingItems.serviceId))
			.where(
				and(
					gte(documents.issuedAt, start),
					lt(documents.issuedAt, end),
					scopeCondition(scope, {
						locationId: documents.issuingLocationId,
						serviceCategoryId: services.serviceCategoryId,
					}),
					input.locationId === undefined
						? undefined
						: eq(documents.issuingLocationId, input.locationId),
					input.serviceCategoryId === undefined
						? undefined
						: eq(services.serviceCategoryId, input.serviceCategoryId)
				)
			)
			.groupBy(locations.id, documents.documentType, status)
			.orderBy(asc(locations.name), asc(locations.id), asc(documents.documentType), asc(status))

		return rows
	}

	private async documentsIssued(input: OperationsReportQuery, scope: ResolvedScope) {
		const rows = await this.documentRows(input, scope)

		return makeReport(
			"Documents issued",
			[
				["location", "Issuing location"],
				["type", "Document type"],
				["status", "Current status"],
				["total", "Documents issued"],
			],
			rows
		)
	}
}
