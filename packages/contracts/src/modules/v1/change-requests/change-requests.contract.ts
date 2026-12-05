import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ChangeApprovalSettingSchema,
	ChangeApproversSchema,
	ChangeRequestIdParamSchema,
	ChangeRequestSchema,
	ListChangeRequestsRequestSchema,
	RejectChangeRequestSchema,
	SetChangeApprovalSettingSchema,
} from "./change-requests.schema.js"

/** ADM-10: major configuration changes held for approval. Every route needs `settings.changes:approve`. */
export const changeRequestsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/settings/change-requests",
			summary: "List change requests",
			description:
				"Held configuration changes with their before and after values; pending ones by default, oldest first.",
			tags: ["Settings"],
		})
		.input(ListChangeRequestsRequestSchema)
		.output(z.array(ChangeRequestSchema)),

	approve: oc
		.route({
			method: "POST",
			path: "/settings/change-requests/{id}/approve",
			summary: "Approve a change request",
			description:
				"Applies the change through its owning service and audits the approval. The requester cannot approve their own change.",
			tags: ["Settings"],
		})
		.input(ChangeRequestIdParamSchema)
		.output(ChangeRequestSchema),

	reject: oc
		.route({
			method: "POST",
			path: "/settings/change-requests/{id}/reject",
			summary: "Reject a change request",
			description: "Applies nothing, records the reason, and notifies the requester.",
			tags: ["Settings"],
		})
		.input(RejectChangeRequestSchema)
		.output(ChangeRequestSchema),

	settings: oc
		.route({
			method: "GET",
			path: "/settings/change-approval",
			summary: "List which change types need approval",
			tags: ["Settings"],
		})
		.output(z.array(ChangeApprovalSettingSchema)),

	setSetting: oc
		.route({
			method: "PUT",
			path: "/settings/change-approval",
			summary: "Turn approval on or off for one change type",
			description: "Later changes of that type follow the new setting. The switch is audited.",
			tags: ["Settings"],
		})
		.input(SetChangeApprovalSettingSchema)
		.output(z.array(ChangeApprovalSettingSchema)),

	approvers: oc
		.route({
			method: "GET",
			path: "/settings/change-approval/approvers",
			summary: "Count the active change approvers",
			description:
				"RON-254: a held change needs an approver other than the requester, so fewer than two active approvers means held changes cannot be approved.",
			tags: ["Settings"],
		})
		.output(ChangeApproversSchema),
}
