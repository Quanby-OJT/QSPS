import { oc } from "@orpc/contract"

import {
	DemoSettlementFileSchema,
	GenerateDemoSettlementSchema,
	ImportSettlementSchema,
	ReconciliationReportQuerySchema,
	ReconciliationReportSchema,
	ResolveSettlementLineSchema,
	SettlementBatchIdSchema,
	SettlementBatchListSchema,
	SettlementBatchSchema,
	SettlementLineSchema,
	SettlementListQuerySchema,
} from "./settlement.schema.js"

/**
 * RON-287 (PAY-8, TOR R014): provider settlement files and reconciliation.
 * Reading needs `payments.reconciliation:read` (Auditor: read-only).
 * Importing, generating a demo file and resolving mismatches need
 * `payments.deposits:verify`.
 */
export const settlementContract = {
	list: oc
		.route({
			method: "GET",
			path: "/settlements",
			summary: "List imported settlement files",
			description:
				"Imported settlement batches, newest settlement day first, with matched and mismatch counts. Needs payments.reconciliation:read.",
			tags: ["Payments"],
		})
		.input(SettlementListQuerySchema)
		.output(SettlementBatchListSchema),
	get: oc
		.route({
			method: "GET",
			path: "/settlements/{batchId}",
			summary: "Read one settlement batch",
			description:
				"One imported settlement batch with every line and how it matched. Needs payments.reconciliation:read.",
			tags: ["Payments"],
		})
		.input(SettlementBatchIdSchema)
		.output(SettlementBatchSchema),
	import: oc
		.route({
			method: "POST",
			path: "/settlements/import",
			summary: "Import a settlement file",
			description:
				"Parse a provider settlement file with the chosen parser and match each line against QSPS payments for that provider and day. The same file cannot be imported twice (409). Audited. Needs payments.deposits:verify.",
			tags: ["Payments"],
		})
		.input(ImportSettlementSchema)
		.output(SettlementBatchSchema),
	resolveLine: oc
		.route({
			method: "POST",
			path: "/settlements/lines/{lineId}/resolve",
			summary: "Resolve a settlement mismatch",
			description:
				"Record how a mismatched line was closed (accepted, corrected by the provider, written off) with a note. Once only (409 after); matched lines cannot be resolved. Audited. Needs payments.deposits:verify.",
			tags: ["Payments"],
		})
		.input(ResolveSettlementLineSchema)
		.output(SettlementLineSchema),
	report: oc
		.route({
			method: "GET",
			path: "/reconciliation-report",
			summary: "Reconciliation report",
			description:
				"Per day and channel: what QSPS recorded as received against what the newest imported settlement file for that provider and day says. Needs payments.reconciliation:read.",
			tags: ["Payments"],
		})
		.input(ReconciliationReportQuerySchema)
		.output(ReconciliationReportSchema),
	generateDemo: oc
		.route({
			method: "POST",
			path: "/settlements/demo-file",
			summary: "Generate a demo settlement file",
			description:
				"Demo only (DEMO_MODE; 404 otherwise). Builds a demo-csv settlement file for a simulated provider and day from its demo payments, optionally with injected mismatches. Nothing is stored. Needs payments.deposits:verify.",
			tags: ["Demo"],
		})
		.input(GenerateDemoSettlementSchema)
		.output(DemoSettlementFileSchema),
}
