import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateImportBatchSchema,
	ImportBatchIdParamSchema,
	ImportBatchSchema,
	ImportRowsPageSchema,
	ListImportRowsRequestSchema,
} from "./imports.schema.js"

/**
 * MIG-1: legacy import batches (Flow F). Every route needs
 * migration.imports:manage. The reconciliation CSV is a plain route
 * (GET /v1/migration/import-batches/{id}/report) because it answers with a file.
 */
export const importsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/migration/import-batches",
			summary: "List legacy import batches",
			description: "The 50 newest batches, newest first. Requires migration.imports:manage.",
			tags: ["Migration"],
		})
		.output(z.array(ImportBatchSchema)),

	create: oc
		.route({
			method: "POST",
			path: "/migration/import-batches",
			summary: "Upload a staging file as a dry-run batch",
			description:
				"Stores and validates every row of a CSV or JSON Lines file. Nothing is written to live tables. Requires migration.imports:manage.",
			tags: ["Migration"],
		})
		.input(CreateImportBatchSchema)
		.output(ImportBatchSchema),

	get: oc
		.route({
			method: "GET",
			path: "/migration/import-batches/{id}",
			summary: "Get one import batch with its counts",
			tags: ["Migration"],
		})
		.input(ImportBatchIdParamSchema)
		.output(ImportBatchSchema),

	rows: oc
		.route({
			method: "GET",
			path: "/migration/import-batches/{id}/rows",
			summary: "List a batch's rows, optionally by status",
			tags: ["Migration"],
		})
		.input(ListImportRowsRequestSchema)
		.output(ImportRowsPageSchema),

	commit: oc
		.route({
			method: "POST",
			path: "/migration/import-batches/{id}/commit",
			summary: "Commit or resume a batch",
			description:
				"Writes the batch's valid rows through the owning services in the background, matched on legacy_id. Also resumes a failed batch. Requires migration.imports:manage.",
			tags: ["Migration"],
		})
		.input(ImportBatchIdParamSchema)
		.output(ImportBatchSchema),
}
