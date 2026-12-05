import { oc } from "@orpc/contract"

import {
	ArchivedNotificationsResponseSchema,
	ArchivedPaymentEventsResponseSchema,
	ArchiveExportRequestSchema,
	ArchiveExportResponseSchema,
	ArchiveSearchRequestSchema,
} from "./archive.schema.js"

/**
 * RON-244 (TOR R173): find, view and export archived notifications and
 * payment events. Searching needs audit.logs:read, exporting
 * audit.logs:export; every retrieval is itself audited.
 */
export const archiveContract = {
	notifications: oc
		.route({
			method: "GET",
			path: "/archive/notifications",
			summary: "Search archived notifications",
			description:
				"Notifications the retention job archived, by Manila date range and reference, newest first, at most 500. Needs audit.logs:read; audited as archive.search.",
			tags: ["Archive"],
		})
		.input(ArchiveSearchRequestSchema)
		.output(ArchivedNotificationsResponseSchema),

	paymentEvents: oc
		.route({
			method: "GET",
			path: "/archive/payment-events",
			summary: "Search archived payment events",
			description:
				"Payment provider events the retention job archived, by Manila date range and reference, newest first, at most 500. Needs audit.logs:read; audited as archive.search.",
			tags: ["Archive"],
		})
		.input(ArchiveSearchRequestSchema)
		.output(ArchivedPaymentEventsResponseSchema),

	export: oc
		.route({
			method: "GET",
			path: "/archive/export",
			summary: "Export archived notifications or payment events as CSV",
			description:
				"The same matches as the search, as CSV. Needs audit.logs:export; audited as archive.export.",
			tags: ["Archive"],
		})
		.input(ArchiveExportRequestSchema)
		.output(ArchiveExportResponseSchema),
}
