import { z } from "zod"

/**
 * ADM-10 (assumption A2): the configuration changes that count as major and can
 * be held until a holder of `settings.changes:approve` approves them.
 */
export const CHANGE_REQUEST_TYPES = [
	"service_fee",
	"policy_value",
	"role_permissions",
	"payment_channel",
] as const

/**
 * RON-253: turning approval off for a type is itself a change that a second
 * approver must approve. It is always held, so it is not one of the
 * switchable {@link CHANGE_REQUEST_TYPES}.
 */
export const APPROVAL_SETTING_CHANGE_TYPE = "approval_setting" as const

/** Every type a change request can have: the switchable ones plus the approval switch itself. */
export const HELD_CHANGE_REQUEST_TYPES = [
	...CHANGE_REQUEST_TYPES,
	APPROVAL_SETTING_CHANGE_TYPE,
] as const

export const CHANGE_REQUEST_TYPE_LABELS: Record<HeldChangeRequestType, string> = {
	service_fee: "Service fees",
	policy_value: "Policy values",
	role_permissions: "Roles and permissions",
	payment_channel: "Payment channels and convenience fees",
	approval_setting: "Approval switch",
}

export const CHANGE_REQUEST_STATUSES = ["pending", "approved", "rejected"] as const

/** The longest rejection reason accepted. */
export const MAX_CHANGE_REJECTION_REASON_LENGTH = 500

const dateField = z
	.union([z.date(), z.string()])
	.transform(value => (typeof value === "string" ? new Date(value) : value))

export const ChangeRequestTypeSchema = z.enum(CHANGE_REQUEST_TYPES)
export const HeldChangeRequestTypeSchema = z.enum(HELD_CHANGE_REQUEST_TYPES)
export const ChangeRequestStatusSchema = z.enum(CHANGE_REQUEST_STATUSES)

/** One held change, with the before and after values the approver decides on. */
export const ChangeRequestSchema = z.object({
	id: z.number().int(),
	type: HeldChangeRequestTypeSchema,
	targetId: z.string(),
	targetLabel: z.string(),
	oldValue: z.record(z.string(), z.unknown()),
	newValue: z.record(z.string(), z.unknown()),
	status: ChangeRequestStatusSchema,
	requestedById: z.string(),
	requestedByEmail: z.string().nullable(),
	requestedAt: dateField,
	decidedByEmail: z.string().nullable(),
	decidedAt: dateField.nullable(),
	rejectionReason: z.string().nullable(),
})

export const ListChangeRequestsRequestSchema = z.object({
	/** Omitted: pending only, oldest first. */
	status: ChangeRequestStatusSchema.optional(),
})

export const ChangeRequestIdParamSchema = z.object({
	id: z.coerce.number().int().positive(),
})

export const RejectChangeRequestSchema = ChangeRequestIdParamSchema.extend({
	reason: z.string().trim().min(1, "Give a reason").max(MAX_CHANGE_REJECTION_REASON_LENGTH),
})

/** Whether changes of one type are held for approval. */
export const ChangeApprovalSettingSchema = z.object({
	type: ChangeRequestTypeSchema,
	label: z.string(),
	required: z.boolean(),
	/**
	 * RON-253: the waiting request to switch approval off for this type, if
	 * any. Missing from responses sent before RON-253.
	 */
	pendingChangeRequestId: z.number().int().nullable().optional(),
})

/** RON-254: change approval needs two people, so it needs at least two approvers. */
export const MIN_CHANGE_APPROVERS = 2

/** RON-254 (R209): how many active staff can approve held changes. */
export const ChangeApproversSchema = z.object({
	approverCount: z.number().int().nonnegative(),
	minimum: z.number().int().positive(),
	/** True while fewer than `minimum` approvers exist: held changes cannot be approved. */
	belowMinimum: z.boolean(),
})

export const SetChangeApprovalSettingSchema = z.object({
	type: ChangeRequestTypeSchema,
	required: z.boolean(),
})

/**
 * Added to the response of every save that can be held: the id of the change
 * request when the change is waiting for approval (the record returned is then
 * still the live one), otherwise null.
 */
export const pendingChangeRequestField = {
	pendingChangeRequestId: z.number().int().nullable().optional(),
}

export type ChangeRequestType = (typeof CHANGE_REQUEST_TYPES)[number]
export type HeldChangeRequestType = (typeof HELD_CHANGE_REQUEST_TYPES)[number]
export type ChangeRequestStatus = (typeof CHANGE_REQUEST_STATUSES)[number]
export type ChangeRequest = z.infer<typeof ChangeRequestSchema>
export type ListChangeRequestsRequest = z.infer<typeof ListChangeRequestsRequestSchema>
export type RejectChangeRequest = z.infer<typeof RejectChangeRequestSchema>
export type ChangeApprovalSetting = z.infer<typeof ChangeApprovalSettingSchema>
export type SetChangeApprovalSetting = z.infer<typeof SetChangeApprovalSettingSchema>
export type ChangeApprovers = z.infer<typeof ChangeApproversSchema>
