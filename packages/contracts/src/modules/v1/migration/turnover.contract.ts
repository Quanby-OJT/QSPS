import { oc } from "@orpc/contract"

import { TurnoverExportListSchema, TurnoverExportSchema } from "./turnover.schema.js"

/**
 * MIG-6: turnover exports (TOR X, XVII, XXII.12). Every route needs
 * migration.exports:create. The archive itself is a plain route
 * (GET /v1/migration/turnover-exports/{id}/download) because it answers with a file.
 */
export const turnoverContract = {
	list: oc
		.route({
			method: "GET",
			path: "/migration/turnover-exports",
			summary: "List turnover exports",
			description:
				"The 20 newest exports, and whether BOQ's encryption key is set. Requires migration.exports:create.",
			tags: ["Migration"],
		})
		.output(TurnoverExportListSchema),

	create: oc
		.route({
			method: "POST",
			path: "/migration/turnover-exports",
			summary: "Request a turnover export",
			description:
				"Starts a background job that builds the encrypted archive. Refused while another export is running or when the key is not set. Requires migration.exports:create.",
			tags: ["Migration"],
		})
		.output(TurnoverExportSchema),
}
