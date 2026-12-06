import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApplicablePoliciesRequestSchema,
	PolicyDocumentSummarySchema,
} from "../policies/policy-documents.schema.js"
import { createBookingErrors } from "./bookings.contract.js"
import {
	BookingFormRequestSchema,
	BookingFormSchema,
	FormUploadInputSchema,
	FormUploadSchema,
} from "./bookings.schema.js"
import {
	ApproveExpediteSchema,
	ExpediteDatesRequestSchema,
	ExpediteDatesSchema,
	ExpediteQueueRequestSchema,
	ExpediteRequestSchema,
	ExpediteSettingsSchema,
	ExpediteSlotSchema,
	ExpediteSlotsRequestSchema,
	RejectExpediteSchema,
	RequestExpediteSchema,
	StaffExpediteRequestSchema,
} from "./expedite.schema.js"

/**
 * BKG-6: Expedite Bookings. Client routes need bookings.expedite:request;
 * staff routes need bookings.expedite:approve (403 and a denied audit
 * without it) and work inside the caller's Scope (404 and a denied audit
 * outside it). The travel document is read through
 * GET /api/v1/expedite/queue/{bookingId}/document, a plain route that
 * answers with the file's bytes.
 */
export const expediteContract = {
	settings: oc
		.route({
			method: "GET",
			path: "/expedite/settings",
			summary: "Whether expedite requests are open",
			description:
				"Reads the Policy booking.expedite_enabled (ADM-6). Needs bookings.expedite:request.",
			tags: ["Expedite"],
		})
		.output(ExpediteSettingsSchema),

	dates: oc
		.route({
			method: "GET",
			path: "/expedite/dates",
			summary: "Which dates can be requested",
			description:
				"RON-297: every date of one Manila month for a Service at a Location, classified by the one expedite date rule (classifyExpediteDate in @repo/contracts): available (an open slot exists: book it normally), fully_booked, too_soon, closed or no_slots (these can be requested while booking.expedite_enabled is on), past, or too_far (beyond booking.expedite_max_days_ahead). Needs bookings.expedite:request.",
			tags: ["Expedite"],
		})
		.input(ExpediteDatesRequestSchema)
		.output(ExpediteDatesSchema),

	policies: oc
		.route({
			method: "GET",
			path: "/expedite/policies",
			summary: "Policies to accept for an expedite request",
			description:
				"The written policies the client must read, and may have to accept, for this Service (ADM-9). Needs bookings.expedite:request.",
			tags: ["Expedite"],
		})
		.input(ApplicablePoliciesRequestSchema)
		.output(z.array(PolicyDocumentSummarySchema)),

	form: oc
		.route({
			method: "GET",
			path: "/expedite/form",
			summary: "The questionnaire for an expedite request",
			description:
				"The Service's active questionnaire (FRM-2), or null when it has none. Needs bookings.expedite:request.",
			tags: ["Expedite"],
		})
		.input(BookingFormRequestSchema)
		.output(BookingFormSchema.nullable()),

	upload: oc
		.route({
			method: "POST",
			path: "/expedite/uploads",
			summary: "Upload a travel document or a file answer",
			description:
				"Stores a PDF, JPG or PNG of at most 5 MB in the caller's own upload folder (FRM-2 FileStorage; the type is checked from the file's bytes) and returns its fileKey. Needs bookings.expedite:request.",
			tags: ["Expedite"],
		})
		.input(FormUploadInputSchema)
		.output(FormUploadSchema),

	mine: oc
		.route({
			method: "GET",
			path: "/expedite/requests",
			summary: "Your expedite requests",
			description:
				"The caller's own expedite requests, newest first, with each decision. Needs bookings.expedite:request.",
			tags: ["Expedite"],
		})
		.output(z.array(ExpediteRequestSchema)),

	request: oc
		.route({
			method: "POST",
			path: "/expedite/requests",
			summary: "Ask for a date with no open slot",
			description:
				"Creates a Booking with kind expedite in pending_approval for the caller; no slot count changes. Clients only: a staff account is refused with 403. Refused with 409 when expedite requests are turned off (booking.expedite_enabled), when the date still has an open slot for this Service at this Location (data openSlots true; the same rule as GET /expedite/dates), when the caller already has a request waiting, or when the caller already has an active booking (RON-250: typed error ACTIVE_BOOKING_EXISTS, as for a checkout). A past date, or one beyond booking.expedite_max_days_ahead, is refused with 400. The questionnaire and policies are checked as for a normal booking. Audited and idempotent. Needs bookings.expedite:request.",
			tags: ["Expedite"],
		})
		.errors(createBookingErrors)
		.input(RequestExpediteSchema)
		.output(ExpediteRequestSchema),

	queue: oc
		.route({
			method: "GET",
			path: "/expedite/queue",
			summary: "Expedite requests to decide",
			description:
				"Requests inside the caller's Scope: waiting ones oldest first, or (decided, approved, rejected, all) the latest 200, newest first. RON-297: filter by serviceId, locationId and a range of requested dates (dateFrom, dateTo). Needs bookings.expedite:approve.",
			tags: ["Expedite"],
		})
		.input(ExpediteQueueRequestSchema)
		.output(z.array(StaffExpediteRequestSchema)),

	slots: oc
		.route({
			method: "GET",
			path: "/expedite/queue/{bookingId}/slots",
			summary: "Slots to assign to an expedite request",
			description:
				"The request's Service and Location slots on one Manila date, with the places left. A full slot can be assigned (it then holds one more than its capacity); disabled slots and slots that have started cannot. Needs bookings.expedite:approve.",
			tags: ["Expedite"],
		})
		.input(ExpediteSlotsRequestSchema)
		.output(z.array(ExpediteSlotSchema)),

	approve: oc
		.route({
			method: "POST",
			path: "/expedite/queue/{bookingId}/approve",
			summary: "Approve an expedite request",
			description:
				"Places the request in the chosen slot, even a full one (capacity exceeded by one), and moves the Booking to pending_payment with the usual payment hold. The client is notified by email (and SMS when they have it on). Refused with 409 when the request was already decided or the client has another active booking (RON-250: unpaid, or paid with an appointment still to come). Audited. Needs bookings.expedite:approve.",
			tags: ["Expedite"],
		})
		.input(ApproveExpediteSchema)
		.output(StaffExpediteRequestSchema),

	reject: oc
		.route({
			method: "POST",
			path: "/expedite/queue/{bookingId}/reject",
			summary: "Reject an expedite request",
			description:
				"Moves the Booking to rejected with the reason, which the client sees. The client is notified. Audited. Needs bookings.expedite:approve.",
			tags: ["Expedite"],
		})
		.input(RejectExpediteSchema)
		.output(StaffExpediteRequestSchema),
}
