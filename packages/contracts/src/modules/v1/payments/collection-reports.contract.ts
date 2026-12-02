import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CloseCollectionDaySchema,
	CollectionOverviewSchema,
	CollectionReportDetailSchema,
	CollectionReportIdSchema,
	CollectionReportListSchema,
	DepositSlipUploadSchema,
	ListCollectionReportsSchema,
	OpenCollectionDayListSchema,
	RecordDepositSchema,
	UploadDepositSlipSchema,
} from "./collection-reports.schema.js"

/**
 * The collecting officer's own collections (PAY-10): `payments.onsite:collect`.
 * Only the caller's own onsite collections and reports.
 */
export const myCollectionsContract = {
	open: oc
		.route({
			method: "GET",
			path: "/my-collections/days/open",
			summary: "My days not closed yet",
			description:
				"The caller's onsite collections not in a report yet, by Location and Manila date.",
			tags: ["Collections"],
		})
		.input(z.object({}))
		.output(OpenCollectionDayListSchema),
	list: oc
		.route({
			method: "GET",
			path: "/my-collections",
			summary: "My closed days",
			tags: ["Collections"],
		})
		.input(ListCollectionReportsSchema)
		.output(CollectionReportListSchema),
	close: oc
		.route({
			method: "POST",
			path: "/my-collections",
			summary: "Close a day's collections",
			description:
				"Lists the caller's onsite receipts for that Location and Manila date in sequence with totals by tender, and locks those Payments into the report. Audited.",
			tags: ["Collections"],
		})
		.input(CloseCollectionDaySchema)
		.output(CollectionReportDetailSchema),
	get: oc
		.route({
			method: "GET",
			path: "/my-collections/{id}",
			summary: "One of my closed days",
			tags: ["Collections"],
		})
		.input(CollectionReportIdSchema)
		.output(CollectionReportDetailSchema),
	uploadSlip: oc
		.route({
			method: "POST",
			path: "/my-collections/slips",
			summary: "Upload a deposit slip",
			description:
				"JPG, PNG or PDF up to 5 MB, checked from the bytes. Returns the key to record with the deposit. Audited.",
			tags: ["Collections"],
		})
		.input(UploadDepositSlipSchema)
		.output(DepositSlipUploadSchema),
	recordDeposit: oc
		.route({
			method: "POST",
			path: "/my-collections/{id}/deposits",
			summary: "Record a deposit",
			description:
				"Bank, date, reference, amount and the uploaded slip, against one of the caller's closed (not yet verified) days. Audited.",
			tags: ["Collections"],
		})
		.input(RecordDepositSchema)
		.output(CollectionReportDetailSchema),
}

/** Supervisors (PAY-10): `payments.deposits:verify`, limited by Location Scope. */
export const collectionReportsContract = {
	overview: oc
		.route({
			method: "GET",
			path: "/collection-reports",
			summary: "Collection reports and open days",
			description:
				"Closed reports and days still open at Locations in the caller's Scope; an open day past the next working day is flagged overdue.",
			tags: ["Collections"],
		})
		.input(ListCollectionReportsSchema)
		.output(CollectionOverviewSchema),
	get: oc
		.route({
			method: "GET",
			path: "/collection-reports/{id}",
			summary: "One collection report",
			tags: ["Collections"],
		})
		.input(CollectionReportIdSchema)
		.output(CollectionReportDetailSchema),
	verify: oc
		.route({
			method: "POST",
			path: "/collection-reports/{id}/verify",
			summary: "Verify a collection report",
			description:
				"A closed report with at least one deposit. Refused (403, audited) for the officer who collected it. Audited.",
			tags: ["Collections"],
		})
		.input(CollectionReportIdSchema)
		.output(CollectionReportDetailSchema),
}
