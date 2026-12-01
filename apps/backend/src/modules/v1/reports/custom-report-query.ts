import { ORPCError } from "@orpc/server"
import { and, eq, gte, lt, sql } from "drizzle-orm"

import type { CustomReportDefinition, CustomReportResult } from "@repo/contracts"
import {
	bookingItems,
	bookings,
	documents,
	locations,
	payments,
	receipts,
	services,
	users,
} from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { scopeCondition, type ResolvedScope } from "@/common/scope/scope-match"

import { customReportFields } from "./custom-report-fields"
import { reportPeriodBounds } from "./report-period"

type Registry = Awaited<ReturnType<typeof customReportFields>>

export function resolveCustomReport(definition: CustomReportDefinition, registry: Registry) {
	const get = (key: string) => {
		const field = registry.get(key)
		if (!field)
			throw new ORPCError("BAD_REQUEST", {
				message: "A selected field is unavailable for this category.",
			})
		return field
	}
	const columns = definition.columns.map(get)
	const groups = definition.groupBy.map(get)
	if (groups.some(field => !field.groupable)) {
		throw new ORPCError("BAD_REQUEST", { message: "A selected field cannot be grouped." })
	}
	if (definition.measures.length && groups.length !== columns.length && groups.length > 0) {
		throw new ORPCError("BAD_REQUEST", {
			message: "Select only grouping columns when calculating grouped results.",
		})
	}

	const measures = definition.measures.map(measure => {
		if (measure.operation === "count") return { label: "Booking items", expression: sql`count(*)` }
		const field = get(measure.field)
		if (field.kind !== "number") {
			throw new ORPCError("BAD_REQUEST", { message: "Sum requires a numeric field." })
		}
		return { label: `Total: ${field.label}`, expression: sql`sum(${field.expression})` }
	})
	const filters = definition.filters.map(filter => {
		const { expression, kind } = get(filter.field)
		let value: string | number | boolean = filter.value
		const range = filter.operator === "atLeast" || filter.operator === "atMost"
		if (kind === "number") {
			value = Number(filter.value)
			if (!Number.isFinite(value))
				throw new ORPCError("BAD_REQUEST", { message: "Enter a valid number." })
		}
		if (kind === "boolean") {
			if (value !== "true" && value !== "false") {
				throw new ORPCError("BAD_REQUEST", { message: "Boolean filters require true or false." })
			}
			value = value === "true"
		}
		if (kind === "date") {
			const parsed = new Date(`${filter.value}T00:00:00Z`)
			if (
				!/^\d{4}-\d{2}-\d{2}$/.test(filter.value) ||
				!Number.isFinite(parsed.valueOf()) ||
				parsed.toISOString().slice(0, 10) !== filter.value
			) {
				throw new ORPCError("BAD_REQUEST", { message: "Enter a valid date in YYYY-MM-DD format." })
			}
		}
		if (
			(range && kind !== "number" && kind !== "date") ||
			(filter.operator === "contains" && kind !== "text")
		) {
			throw new ORPCError("BAD_REQUEST", {
				message: "This operator is unavailable for the selected field.",
			})
		}
		switch (filter.operator) {
			case "equals":
				return kind === "text"
					? sql`lower(${expression}::text) = lower(btrim(${value}::text))`
					: sql`${expression} = ${value}`
			case "contains":
				return sql`strpos(lower(${expression}), lower(${value}::text)) > 0`
			case "atLeast":
				return sql`${expression} >= ${value}`
			case "atMost":
				return sql`${expression} <= ${value}`
		}
	})

	return { columns, groups, measures, filters }
}

export async function queryCustomReport(
	input: {
		dateFrom: string
		dateTo: string
		categoryId: number
		definition: CustomReportDefinition
	},
	scope: ResolvedScope,
	page = 1,
	pageSize?: number
): Promise<CustomReportResult> {
	const { columns, groups, measures, filters } = resolveCustomReport(
		input.definition,
		await customReportFields(input.categoryId)
	)
	const selectors = measures.length ? [...groups, ...measures] : columns
	const { start } = reportPeriodBounds("day", input.dateFrom)
	const { end } = reportPeriodBounds("day", input.dateTo)
	const conditions = and(
		eq(services.serviceCategoryId, input.categoryId),
		gte(bookings.createdAt, start),
		lt(bookings.createdAt, end),
		scopeCondition(scope, {
			locationId: bookingItems.locationId,
			serviceCategoryId: services.serviceCategoryId,
		}),
		...filters
	)
	const keys = selectors.map((_, index) => `column${index}`)
	const groupExpressions = sql.join(
		groups.map((_, index) => sql.raw(String(index + 1))),
		sql`, `
	)
	const order = measures.length
		? groups.length
			? sql`order by ${groupExpressions}`
			: sql``
		: sql`order by ${bookings.createdAt}, ${bookingItems.id}`

	const result = await db.execute<Record<string, CustomReportResult["rows"][number][number]>>(sql`
		select ${sql.join(
			selectors.map(
				(field, i) => sql`to_jsonb(${field.expression}) as ${sql.identifier(keys[i]!)}`
			),
			sql`, `
		)}
		from ${bookingItems}
		join ${bookings} on ${bookings.id} = ${bookingItems.bookingId}
		join ${services} on ${services.id} = ${bookingItems.serviceId}
		join ${locations} on ${locations.id} = ${bookingItems.locationId}
		join ${users} on ${users.id} = ${bookings.clientId}
		left join lateral (
			select ${payments.channelCode} as channel, ${payments.status} as status, ${receipts.receiptNumber} as receipt
			from ${payments}
			left join ${receipts} on ${receipts.paymentId} = ${payments.id}
			where ${payments.bookingId} = ${bookings.id}
			order by (${payments.status} in ('succeeded', 'refunded')) desc, ${payments.createdAt} desc, ${payments.id} desc limit 1
		) payment_row on true
		left join lateral (
			select ${documents.documentNumber} as number, ${documents.documentType} as type, ${documents.status} as status
			from ${documents}
			where ${documents.bookingItemId} = ${bookingItems.id}
			order by ${documents.issuedAt} desc, ${documents.id} desc limit 1
		) document_row on true
		where ${conditions}
		${groups.length ? sql`group by ${groupExpressions}` : sql``}
		${order}
		${pageSize === undefined ? sql`` : sql`limit ${pageSize + 1} offset ${(page - 1) * pageSize}`}
	`)

	return {
		columns: selectors.map(field => field.label),
		rows: result.rows.slice(0, pageSize).map(row => keys.map(key => row[key] ?? null)),
		page,
		pageSize: pageSize ?? Math.max(1, result.rows.length),
		hasMore: pageSize !== undefined && result.rows.length > pageSize,
	}
}
