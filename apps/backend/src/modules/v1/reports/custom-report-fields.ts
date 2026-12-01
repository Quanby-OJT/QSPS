import { and, asc, eq, ne, sql, type SQL } from "drizzle-orm"

import type { CustomReportField } from "@repo/contracts"
import {
	bookingItems,
	bookings,
	formFields,
	formSubmissions,
	formTemplates,
	locations,
	paymentChannels,
	services,
	serviceSteps,
	stepResults,
	users,
} from "@repo/db/schema"

import { db } from "@/common/database/database.client"

type Field = CustomReportField & { expression: SQL }
/** A stored code such as in_assessment, shown as "In assessment" like the other reports. */
const readable = (value: SQL) =>
	sql`upper(left(${value}::text, 1)) || replace(substr(${value}::text, 2), '_', ' ')`
const field = (
	key: string,
	label: string,
	source: Field["source"],
	expression: SQL,
	options: Partial<Pick<Field, "kind" | "groupable">> = {}
): Field => ({ key, label, source, expression, kind: "text", groupable: true, ...options })

const fixedFields = [
	field("reference", "Reference number", "Booking", sql`${bookings.referenceNumber}`),
	field(
		"bookedAt",
		"Booking date (Manila)",
		"Booking",
		sql`to_char(${bookings.createdAt} + interval '8 hours', 'YYYY-MM-DD')`,
		{ kind: "date" }
	),
	field("location", "Location", "Booking", sql`${locations.name}`),
	field("service", "Service", "Booking", sql`${services.name}`),
	field("bookingStatus", "Booking status", "Booking", readable(sql`${bookings.status}`)),
	field("itemStatus", "Item status", "Booking", readable(sql`${bookingItems.status}`)),
	field(
		"itemFee",
		"Service fee (PHP)",
		"Booking",
		sql`round(${bookingItems.feeCentavos} / 100.0, 2)`,
		{
			kind: "number",
		}
	),
	field("clientName", "Client name", "Client profile", sql`${users.name}`, { groupable: false }),
	field("nationality", "Nationality", "Client profile", sql`${users.nationality}`),
	field(
		"paymentChannel",
		"Payment channel",
		"Payment",
		sql`coalesce((select ${paymentChannels.name} from ${paymentChannels} where ${paymentChannels.code} = payment_row.channel), upper(left(payment_row.channel, 1)) || substr(payment_row.channel, 2))`
	),
	field("paymentStatus", "Payment status", "Payment", readable(sql`payment_row.status`)),
	field("receipt", "Receipt number", "Payment", sql`payment_row.receipt`, { groupable: false }),
	field("documentNumber", "Document number", "Document", sql`document_row.number`, {
		groupable: false,
	}),
	field("documentType", "Document type", "Document", sql`document_row.type`),
	field("documentStatus", "Document status", "Document", readable(sql`document_row.status`)),
]

function reportAnswer(answers: SQL, fieldId: number, kind: Field["kind"], multipleChoice: boolean) {
	const json = sql`(${answers} -> ${String(fieldId)}::text)`
	if (multipleChoice) {
		return sql`case when jsonb_typeof(${json}) = 'array' then (
			select string_agg(choice, ', ' order by position)
			from jsonb_array_elements_text(${json}) with ordinality as options(choice, position)
		) end`
	}
	const type = kind === "number" || kind === "boolean" ? kind : "string"
	const text = sql`(${json} #>> '{}')`
	const value =
		kind === "number" ? sql`${text}::numeric` : kind === "boolean" ? sql`${text}::boolean` : text
	return sql`case when jsonb_typeof(${json}) = ${type} then ${value} end`
}

export async function customReportFields(categoryId: number) {
	const fields = await db
		.select({
			id: formFields.id,
			label: formFields.label,
			type: formFields.type,
			purpose: formTemplates.purpose,
			templateId: formTemplates.id,
			version: formTemplates.version,
			stepId: formTemplates.serviceStepId,
			stepName: serviceSteps.name,
			service: services.name,
		})
		.from(formFields)
		.innerJoin(formTemplates, eq(formTemplates.id, formFields.formTemplateId))
		.innerJoin(services, eq(services.id, formTemplates.serviceId))
		.leftJoin(serviceSteps, eq(serviceSteps.id, formTemplates.serviceStepId))
		.where(and(eq(services.serviceCategoryId, categoryId), ne(formTemplates.status, "draft")))
		.orderBy(asc(services.name), asc(formTemplates.id), asc(formFields.position))

	const dynamic: Field[] = []
	for (const row of fields) {
		// A file answer is a storage key, so it has no report representation.
		if (row.type === "file") continue
		const kind =
			row.type === "number"
				? "number"
				: row.type === "yes_no"
					? "boolean"
					: row.type === "date"
						? "date"
						: "text"
		const label = [row.service, row.stepName, `v${row.version}`, row.label]
			.filter(Boolean)
			.join(" / ")
		const multipleChoice = row.type === "multiple_choice"
		const options = { kind, groupable: row.type !== "text" && !multipleChoice } as const
		if (row.purpose === "questionnaire") {
			dynamic.push(
				field(
					`answer-${row.id}`,
					label,
					"Questionnaire",
					sql`(
				select ${reportAnswer(sql`${formSubmissions.answers}`, row.id, kind, multipleChoice)}
				from ${formSubmissions}
				where ${formSubmissions.bookingItemId} = ${bookingItems.id}
					and ${formSubmissions.formTemplateId} = ${row.templateId}
			)`,
					options
				)
			)
		} else if (row.stepId !== null) {
			dynamic.push(
				field(
					`step-${row.id}`,
					label,
					"Step result",
					sql`(
				select case when latest.template_id = ${row.templateId}
					then ${reportAnswer(sql`latest.answers`, row.id, kind, multipleChoice)} end
				from (
					select ${stepResults.formTemplateId} as template_id, ${stepResults.answers} as answers
					from ${stepResults}
					where ${stepResults.bookingItemId} = ${bookingItems.id}
						and ${stepResults.serviceStepId} = ${row.stepId}
					order by ${stepResults.version} desc limit 1
				) latest
			)`,
					options
				)
			)
		}
	}

	return new Map([...fixedFields, ...dynamic].map(item => [item.key, item]))
}
