import { sql } from "drizzle-orm"

import type { SeedModule } from "./context.js"

/**
 * Demo flow 3.6b (CRT-4, TOR R122-R123): staff print the Local or Foreign
 * Application Form and the Request for Payment from a Physical Examination
 * item, and both buttons only show when the client answered "Applicant type".
 * The history seed books PE items without questionnaire answers, so this
 * fills them in from the Service's published questionnaire: even item ids
 * Local, odd ids Foreign, so both forms can be shown.
 *
 * Answers are keyed by question id, as the booking API stores them. Items
 * that already have answers are left alone, so a re-run changes nothing.
 * All values are made up.
 */
export const peFormsModule: SeedModule = {
	name: "pe-forms",
	async run({ tx, summary }) {
		const result = await tx.execute(sql`
			WITH template AS (
				SELECT t.id
				FROM form_templates t
				JOIN services s ON s.id = t.service_id
				WHERE s.code = 'PHYSICAL-EXAM' AND t.status = 'published' AND t.is_active
				ORDER BY t.version DESC
				LIMIT 1
			),
			fields AS (
				SELECT f.id, f.label FROM form_fields f JOIN template ON f.form_template_id = template.id
			),
			items AS (
				SELECT bi.id
				FROM booking_items bi
				JOIN services s ON s.id = bi.service_id
				WHERE s.code = 'PHYSICAL-EXAM'
					AND NOT EXISTS (SELECT 1 FROM form_submissions fs WHERE fs.booking_item_id = bi.id)
			)
			INSERT INTO form_submissions (booking_item_id, form_template_id, answers)
			SELECT
				items.id,
				template.id,
				(
					SELECT jsonb_object_agg(
						fields.id::text,
						CASE fields.label
							WHEN 'Applicant type' THEN
								CASE WHEN items.id % 2 = 0 THEN 'Local' ELSE 'Foreign' END
							WHEN 'Purpose of examination' THEN
								CASE WHEN items.id % 2 = 0 THEN 'Pre-employment' ELSE 'Seafarer deployment' END
							WHEN 'Passport or ID number' THEN 'P' || lpad(items.id::text, 7, '0') || 'A'
							WHEN 'Present address' THEN
								(items.id % 90 + 10)::text || ' Demo Street, Ermita, Manila'
							ELSE 'Demo answer'
						END
					)
					FROM fields
				)
			FROM items CROSS JOIN template
			WHERE EXISTS (SELECT 1 FROM fields WHERE fields.label = 'Applicant type')
			ON CONFLICT (booking_item_id) DO NOTHING
			RETURNING booking_item_id
		`)
		summary["pe forms: new questionnaire answers"] = result.rowCount ?? 0
	},
}
