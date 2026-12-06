import { z } from "zod"

import { FORM_UPLOAD_KEY_PATTERN } from "../forms/form-answers.js"
import { BusinessDateSchema, BusinessMonthSchema } from "../schedules/schedules.schema.js"
import { BookingItemFormInputSchema, BookingStatusSchema } from "./bookings.schema.js"
import { EXPEDITE_DATE_STATUSES } from "./expedite-dates.js"

/**
 * Expedite Bookings (BKG-6, TOR §VIII.2 and §VIII.3). A client with
 * `bookings.expedite:request` asks for a date that has no open slot for a
 * Service at a Location, with a reason and optionally a travel document.
 * The request is a Booking with `kind = expedite` in `pending_approval`; it
 * takes no place in any slot. Staff with `bookings.expedite:approve` inside
 * their Scope approve it by assigning a slot (even a full one, which then
 * holds one more than its capacity) or reject it with a reason.
 */

const dateField = z.union([z.date(), z.string()]).transform(value => new Date(value))

export const MIN_EXPEDITE_REASON_LENGTH = 10
export const MAX_EXPEDITE_REASON_LENGTH = 1000
export const MIN_EXPEDITE_REJECTION_LENGTH = 5
export const MAX_EXPEDITE_REJECTION_LENGTH = 500

/** Whether clients may send expedite requests now (Policy `booking.expedite_enabled`). */
export const ExpediteSettingsSchema = z.object({
	enabled: z.boolean(),
	/** RON-297: Policy `booking.expedite_short_notice_hours`. */
	shortNoticeHours: z.number().int().min(0).optional(),
	/** RON-297: Policy `booking.expedite_max_days_ahead`. */
	maxDaysAhead: z.number().int().min(0).optional(),
})

/** RON-297: the date calendar for one Service at one Location in one Manila month. */
export const ExpediteDatesRequestSchema = z.object({
	serviceId: z.coerce.number().int().positive(),
	locationId: z.coerce.number().int().positive(),
	month: BusinessMonthSchema,
})

export const ExpediteDateStatusSchema = z.enum(EXPEDITE_DATE_STATUSES)

/** One date of the calendar, classified by `classifyExpediteDate` (expedite-dates.ts). */
export const ExpediteDateSchema = z.object({
	/** YYYY-MM-DD, Manila */
	date: z.string(),
	status: ExpediteDateStatusSchema,
	/** Whether an expedite request may be sent for this date now. */
	requestable: z.boolean(),
	/** Slots still open for normal booking; book one of them instead. */
	openSlotCount: z.number().int().min(0),
})

export const ExpediteDatesSchema = z.object({
	month: z.string(),
	/** Today in Manila, YYYY-MM-DD. */
	today: z.string(),
	enabled: z.boolean(),
	shortNoticeHours: z.number().int().min(0),
	maxDaysAhead: z.number().int().min(0),
	/** Every date of the month, in order. */
	dates: z.array(ExpediteDateSchema),
})

/** The optional travel document: an upload made through the expedite upload route. */
export const ExpediteTravelDocumentInputSchema = z.object({
	fileKey: z.string().regex(FORM_UPLOAD_KEY_PATTERN, "Upload the travel document again"),
	fileName: z.string().trim().min(1).max(200),
})

/** A client's expedite request. */
export const RequestExpediteSchema = z.object({
	serviceId: z.number().int().positive(),
	locationId: z.number().int().positive(),
	/** The Manila date wanted; it must have no open slot for this Service there. */
	requestedDate: BusinessDateSchema,
	reason: z
		.string()
		.trim()
		.min(
			MIN_EXPEDITE_REASON_LENGTH,
			`Explain why you need this date in at least ${MIN_EXPEDITE_REASON_LENGTH} characters`
		)
		.max(
			MAX_EXPEDITE_REASON_LENGTH,
			`Keep the reason under ${MAX_EXPEDITE_REASON_LENGTH} characters`
		),
	travelDocument: ExpediteTravelDocumentInputSchema.nullish(),
	/** FRM-2: required when the Service has an active questionnaire. */
	form: BookingItemFormInputSchema.optional(),
	/** ADM-9: the policy versions the client accepted. */
	acceptedPolicyDocumentIds: z
		.array(z.number().int().positive())
		.max(100)
		.default([])
		.transform(ids => [...new Set(ids)]),
})

/** The slot an approved request was placed in. */
export const ExpediteAssignedSlotSchema = z.object({
	scheduleSlotId: z.number().int().positive(),
	startsAt: dateField,
	endsAt: dateField,
})

/** One expedite request, as its client sees it. */
export const ExpediteRequestSchema = z.object({
	bookingId: z.number().int().positive(),
	referenceNumber: z.string(),
	/** `pending_approval` while waiting; `pending_payment` (and later) once approved; `rejected`. */
	status: BookingStatusSchema,
	serviceId: z.number().int().positive(),
	serviceName: z.string(),
	locationId: z.number().int().positive(),
	locationName: z.string(),
	/** YYYY-MM-DD */
	requestedDate: z.string(),
	reason: z.string(),
	/** Shown back to the client; the file itself is only read by staff. */
	travelDocumentName: z.string().nullable(),
	feeCentavos: z.number().int().min(0),
	createdAt: dateField,
	decidedAt: dateField.nullable(),
	rejectionReason: z.string().nullable(),
	/** Set once approved. */
	assignedSlot: ExpediteAssignedSlotSchema.nullable(),
	/** When an approved, unpaid request stops holding its place. */
	holdExpiresAt: dateField.nullable(),
})

/** One expedite request in the staff approval queue. */
export const StaffExpediteRequestSchema = ExpediteRequestSchema.extend({
	clientName: z.string(),
	/** Null for a mobile-only client (PRC-2b). */
	clientEmail: z.string().nullable(),
	clientMobile: z.string().nullable(),
	hasTravelDocument: z.boolean(),
	decidedByName: z.string().nullable(),
})

/**
 * Queue lists: waiting (`pending`), decided either way (`decided`), only
 * `approved`, only `rejected`, or `all`.
 */
export const EXPEDITE_QUEUE_FILTERS = ["pending", "decided", "approved", "rejected", "all"] as const

/**
 * Waiting requests (oldest first), or the others (newest first, at most 200).
 * RON-297: optionally only one Service, one Location, and a range of requested dates.
 */
export const ExpediteQueueRequestSchema = z
	.object({
		status: z.enum(EXPEDITE_QUEUE_FILTERS).default("pending"),
		serviceId: z.coerce.number().int().positive().optional(),
		locationId: z.coerce.number().int().positive().optional(),
		/** First requested date to include, YYYY-MM-DD. */
		dateFrom: BusinessDateSchema.optional(),
		/** Last requested date to include, YYYY-MM-DD. */
		dateTo: BusinessDateSchema.optional(),
	})
	.refine(({ dateFrom, dateTo }) => !dateFrom || !dateTo || dateFrom <= dateTo, {
		path: ["dateTo"],
		message: "The end date must be on or after the start date",
	})

export const ExpediteBookingIdSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
})

/** Slots staff may assign: the request's Service and Location on one Manila date. */
export const ExpediteSlotsRequestSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
	date: BusinessDateSchema,
})

export const ExpediteSlotSchema = z.object({
	id: z.number().int().positive(),
	startsAt: dateField,
	endsAt: dateField,
	capacity: z.number().int().min(0),
	bookedCount: z.number().int().min(0),
	/** Places left; 0 or less means approving goes over capacity by one. */
	remaining: z.number().int(),
	/** Disabled or blocked slots, and slots that have started, cannot be assigned. */
	assignable: z.boolean(),
})

export const ApproveExpediteSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
	scheduleSlotId: z.number().int().positive(),
})

export const RejectExpediteSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
	reason: z
		.string()
		.trim()
		.min(MIN_EXPEDITE_REJECTION_LENGTH, "Give the client a reason")
		.max(
			MAX_EXPEDITE_REJECTION_LENGTH,
			`Keep the reason under ${MAX_EXPEDITE_REJECTION_LENGTH} characters`
		),
})

export type ExpediteSettings = z.infer<typeof ExpediteSettingsSchema>
export type ExpediteDatesRequest = z.infer<typeof ExpediteDatesRequestSchema>
export type ExpediteDate = z.infer<typeof ExpediteDateSchema>
export type ExpediteDates = z.infer<typeof ExpediteDatesSchema>
export type ExpediteTravelDocumentInput = z.infer<typeof ExpediteTravelDocumentInputSchema>
export type RequestExpediteInput = z.infer<typeof RequestExpediteSchema>
export type ExpediteAssignedSlot = z.infer<typeof ExpediteAssignedSlotSchema>
export type ExpediteRequest = z.infer<typeof ExpediteRequestSchema>
export type StaffExpediteRequest = z.infer<typeof StaffExpediteRequestSchema>
export type ExpediteQueueFilter = (typeof EXPEDITE_QUEUE_FILTERS)[number]
export type ExpediteQueueRequest = z.infer<typeof ExpediteQueueRequestSchema>
export type ExpediteSlotsRequest = z.infer<typeof ExpediteSlotsRequestSchema>
export type ExpediteSlot = z.infer<typeof ExpediteSlotSchema>
export type ApproveExpediteInput = z.infer<typeof ApproveExpediteSchema>
export type RejectExpediteInput = z.infer<typeof RejectExpediteSchema>
