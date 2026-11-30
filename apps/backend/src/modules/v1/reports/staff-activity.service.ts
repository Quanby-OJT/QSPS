import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, eq, sql, type SQL } from "drizzle-orm"

import type {
	StaffActivityDetail,
	StaffActivityDetailQuery,
	StaffActivityExportQuery,
	StaffActivityFilters,
	StaffActivitySummary,
} from "@repo/contracts"
import { bookingItems, services } from "@repo/db/schema"

import { AuditArchiveService } from "@/common/archive/audit-archive.service"
import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { ExportService } from "@/common/export/export.service"
import { scopeCondition, type ResolvedScope } from "@/common/scope/scope-match"
import { manilaDateOf } from "@/modules/v1/schedules/manila-time"

import { reportPeriodBounds } from "./report-period"

const ACTIONS = [
	"booking_item.check_in",
	"assessment.create",
	"assessment.approve",
	"assessment.send_back",
	"assessment.override",
	"document.issue",
	"document.reissue",
	"booking.create",
	"payment.collect_onsite",
] as const

const DETAIL_PAGE_SIZE = 50

type AuditPayload = { assessmentId?: unknown; supersededBy?: unknown }

function auditPayload(value: unknown): AuditPayload {
	return value !== null && typeof value === "object" ? (value as AuditPayload) : {}
}

function idText(value: unknown): string | null {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0
		? String(value)
		: null
}

function rosterCondition(input: StaffActivityFilters, scope: ResolvedScope): SQL {
	if (scope.nationwide && input.locationId === undefined && input.serviceCategoryId === undefined) {
		return sql`true`
	}

	const selected = sql`
		(${input.locationId ?? null}::int is null or us.location_id is null
			or us.location_id = ${input.locationId ?? null}::int)
		and
		(${input.serviceCategoryId ?? null}::int is null or us.service_category_id is null
			or us.service_category_id = ${input.serviceCategoryId ?? null}::int)
	`

	const viewer = scope.nationwide
		? sql`true`
		: sql`exists (
			select 1
			from jsonb_to_recordset(${JSON.stringify(scope.entries)}::jsonb)
				as allowed("locationId" int, "serviceCategoryId" int)
			where (allowed."locationId" is null or us.location_id is null
				or allowed."locationId" = us.location_id)
			and (${input.locationId ?? null}::int is null or allowed."locationId" is null
				or allowed."locationId" = ${input.locationId ?? null}::int)
			and (allowed."serviceCategoryId" is null or us.service_category_id is null
				or allowed."serviceCategoryId" = us.service_category_id)
			and (${input.serviceCategoryId ?? null}::int is null
				or allowed."serviceCategoryId" is null
				or allowed."serviceCategoryId" = ${input.serviceCategoryId ?? null}::int)
		)`

	return sql`exists (
		select 1 from user_scopes us where us.user_id = u.id and ${selected} and ${viewer}
	)`
}

@Injectable()
export class StaffActivityService {
	constructor(
		private readonly archive: AuditArchiveService,
		private readonly exporter: ExportService,
		private readonly audit: AuditService
	) {}

	async summary(input: StaffActivityFilters, scope: ResolvedScope): Promise<StaffActivitySummary> {
		const rows = await this.query<StaffActivitySummary["rows"][number]>(
			input,
			scope,
			sql`
				select u.id as "staffId", u.name as "staffName",
					(count(*) filter (where a.kind = 'check-in'))::int as "checkIns",
					(count(*) filter (where a.kind = 'assessment' and a.outcome = 'cleared'))::int as cleared,
					(count(*) filter (where a.kind = 'assessment' and a.outcome = 'returned'))::int as returned,
					(count(*) filter (where a.kind = 'assessment' and a.outcome = 'rejected'))::int as rejected,
					(count(*) filter (where a.kind = 'document'))::int as documents,
					(count(*) filter (where a.kind = 'walk-in'))::int as "walkIns",
					(count(*) filter (where a.kind = 'payment'))::int as payments,
					coalesce(sum(a.amount_centavos), 0)::float8 as "collectedCentavos"
				from users u
				left join activity a on a.actor_id = u.id
				where u.account_type = 'staff'
				group by u.id
				having count(a.audit_id) > 0 or (
					u.deleted_at is null and u.disabled_at is null and ${rosterCondition(input, scope)}
				)
				order by u.name, u.id
			`
		)
		return { rows }
	}

	async detail(
		input: StaffActivityDetailQuery,
		scope: ResolvedScope
	): Promise<StaffActivityDetail> {
		const rows = await this.query<StaffActivityDetail["rows"][number]>(
			input,
			scope,
			sql`
				select a.audit_id as "auditId",
					a.action,
					to_char(a.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at,
					b.reference_number as "referenceNumber"
				from activity a
				join users u on u.id = a.actor_id and u.account_type = 'staff'
				join bookings b on b.id = a.booking_id
				where a.actor_id = ${input.staffId}
					and (${input.before ?? null}::int is null or a.audit_id < ${input.before ?? null}::int)
				order by a.audit_id desc
				limit ${DETAIL_PAGE_SIZE + 1}
			`
		)
		const page = rows.slice(0, DETAIL_PAGE_SIZE)
		return {
			rows: page,
			nextBefore: rows.length > DETAIL_PAGE_SIZE ? (page.at(-1)?.auditId ?? null) : null,
		}
	}

	async export(input: StaffActivityExportQuery, scope: ResolvedScope, actorId: string) {
		const { format, ...filters } = input
		const report = await this.summary(filters, scope)
		const rows = report.rows.map(row => ({
			...row,
			collectedPesos: (row.collectedCentavos / 100).toFixed(2),
		}))

		const file = await this.exporter.exportTable({
			format,
			fileBaseName: `qsps-staff-activity-${filters.period}-${filters.date}`,
			title: `Staff activity (${filters.period} of ${filters.date}, Asia/Manila)`,
			columns: [
				{ key: "staffName", header: "Staff member" },
				{ key: "checkIns", header: "Check-ins" },
				{ key: "cleared", header: "Cleared" },
				{ key: "returned", header: "Returned" },
				{ key: "rejected", header: "Rejected" },
				{ key: "documents", header: "Documents issued" },
				{ key: "walkIns", header: "Walk-ins encoded" },
				{ key: "payments", header: "Payments collected" },
				{ key: "collectedPesos", header: "Collected (PHP)" },
			],
			rows,
		})

		await this.audit.record({
			domain: "reports",
			action: "staff_activity.export",
			actorId,
			targetType: "staff_activity_report",
			newValue: { ...filters, format, rowCount: rows.length },
		})

		return {
			fileName: file.fileName,
			mimeType: file.mimeType,
			contentBase64: file.buffer.toString("base64"),
			rowCount: rows.length,
		}
	}

	private async archivedEvents(start: Date, end: Date) {
		const from = manilaDateOf(start)
		const to = manilaDateOf(new Date(end.getTime() - 1))
		const events = []

		for (const action of ACTIONS) {
			const result = await this.archive.search({ from, to, action, outcome: "success" })
			if (result.unreadableFiles > 0) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: "Some audit archives could not be verified.",
				})
			}
			if (result.truncated) {
				throw new ORPCError("BAD_REQUEST", {
					message: "This period spans too much archived activity. Choose a shorter period.",
				})
			}

			for (const entry of result.entries) {
				if (entry.action !== action || !entry.actorId) continue
				const payload = auditPayload(entry.newValue)
				events.push({
					id: entry.id,
					actor_id: entry.actorId,
					action: entry.action,
					target_type: entry.targetType,
					target_id: entry.targetId,
					created_at: entry.createdAt.toISOString().slice(0, -1),
					assessment_id: idText(payload.assessmentId),
					replacement_id: idText(payload.supersededBy),
				})
			}
		}

		return events
	}

	private async query<Row extends Record<string, unknown>>(
		input: StaffActivityFilters,
		scope: ResolvedScope,
		select: SQL
	): Promise<Row[]> {
		const { start, end } = reportPeriodBounds(input.period, input.date)
		const fromUtc = start.toISOString().slice(0, -1)
		const toUtc = end.toISOString().slice(0, -1)
		const itemFilter = and(
			scopeCondition(scope, {
				locationId: bookingItems.locationId,
				serviceCategoryId: services.serviceCategoryId,
			}),
			input.locationId === undefined ? undefined : eq(bookingItems.locationId, input.locationId),
			input.serviceCategoryId === undefined
				? undefined
				: eq(services.serviceCategoryId, input.serviceCategoryId)
		)

		return db.transaction(
			async tx => {
				// Take the live snapshot before looking for archives. An event moved
				// during the request can appear in both sources and is deduplicated by ID.
				await tx.execute(sql`select txid_current_snapshot()`)
				const archived = await this.archivedEvents(start, end)

				const result = await tx.execute<Row>(sql`
					with raw_events as (
						select id, actor_id, action, target_type, target_id, created_at,
							new_value ->> 'assessmentId' as assessment_id,
							new_value ->> 'supersededBy' as replacement_id
						from audit_log
						where outcome = 'success' and actor_id is not null
							and created_at >= ${fromUtc}::timestamp and created_at < ${toUtc}::timestamp
							and action in (${sql.join(
								ACTIONS.map(action => sql`${action}`),
								sql`, `
							)})
						union all
						select id, actor_id, action, target_type, target_id, created_at,
							assessment_id, replacement_id
						from jsonb_to_recordset(${JSON.stringify(archived)}::jsonb) as archived_event(
							id int, actor_id text, action text, target_type text, target_id text,
							created_at timestamp, assessment_id text, replacement_id text
						)
					),
					events as (
						select distinct on (id) * from raw_events order by id
					),
					visible_items as (
						select ${bookingItems.id} as id, ${bookingItems.bookingId} as booking_id,
							${bookingItems.locationId} as location_id, ${bookingItems.feeCentavos} as fee_centavos
						from ${bookingItems}
						join ${services} on ${services.id} = ${bookingItems.serviceId}
						where ${itemFilter ?? sql`true`}
					),
					visible_bookings as (
						select booking_id, count(*) as item_count, sum(fee_centavos) as fee_centavos
						from visible_items
						group by booking_id
					),
					activity as (
						select e.id as audit_id, e.actor_id, e.action, e.created_at, i.booking_id,
							'check-in'::text as kind, null::text as outcome, null::bigint as amount_centavos
						from events e
						join visible_items i on i.id::text = e.target_id
						where e.action = 'booking_item.check_in' and e.target_type = 'booking_item'

						union all
						select e.id, e.actor_id, e.action, e.created_at, i.booking_id,
							'assessment', a.outcome, null
						from events e
						join assessments a on a.id::text = e.assessment_id and a.staff_id = e.actor_id
						join visible_items i on i.id = a.booking_item_id and i.id::text = e.target_id
						where e.action in ('assessment.create', 'assessment.approve',
							'assessment.send_back', 'assessment.override')
							and e.target_type = 'booking_item'

						union all
						select e.id, e.actor_id, e.action, e.created_at, i.booking_id,
							'document', null, null
						from events e
						join documents d on d.id::text = case
							when e.action = 'document.reissue' then e.replacement_id else e.target_id end
							and d.issued_by = e.actor_id
						join visible_items i on i.id = d.booking_item_id and i.location_id = d.issuing_location_id
						where e.action in ('document.issue', 'document.reissue') and e.target_type = 'document'

						union all
						select e.id, e.actor_id, e.action, e.created_at, b.id,
							'walk-in', null, null
						from events e
						join bookings b on b.id::text = e.target_id and b.created_by = e.actor_id
						join visible_bookings vb on vb.booking_id = b.id
						where e.action = 'booking.create' and e.target_type = 'booking' and b.kind = 'walk-in'

						union all
						select e.id, e.actor_id, e.action, e.created_at, p.booking_id, 'payment', null,
							case when vb.item_count = (
								select count(*) from booking_items all_items where all_items.booking_id = p.booking_id
							) then p.amount_centavos::bigint else vb.fee_centavos end
						from events e
						join payments p on p.id::text = e.target_id and p.collected_by = e.actor_id
						join receipts r on r.payment_id = p.id
						join visible_bookings vb on vb.booking_id = p.booking_id
						where e.action = 'payment.collect_onsite' and e.target_type = 'payment'
					)
					${select}
				`)
				return result.rows as Row[]
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)
	}
}
