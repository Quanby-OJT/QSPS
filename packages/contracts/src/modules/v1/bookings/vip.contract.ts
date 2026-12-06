import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApplicablePoliciesRequestSchema,
	PolicyDocumentSummarySchema,
} from "../policies/policy-documents.schema.js"
import {
	BookingFormRequestSchema,
	BookingFormSchema,
	BookingSchema,
	FormUploadInputSchema,
	FormUploadSchema,
} from "./bookings.schema.js"
import {
	CreateVipBookingSchema,
	VipOptionsSchema,
	VipSlotsRequestSchema,
	VipSlotsSchema,
} from "./vip.schema.js"
import { WalkInClientLookupSchema, WalkInClientSchema } from "./walk-in.schema.js"

/**
 * BKG-7: VIP Bookings. Every route needs bookings.vip:create (403 and a
 * denied audit without it) and works inside the caller's Scope (404 and a
 * denied audit outside it).
 */
export const vipContract = {
	lookupClients: oc
		.route({
			method: "GET",
			path: "/vip/clients",
			summary: "Find an existing client account",
			description:
				"Client accounts with exactly this email address or mobile number (same rules as walk-in lookup). Needs bookings.vip:create.",
			tags: ["VIP"],
		})
		.input(WalkInClientLookupSchema)
		.output(z.array(WalkInClientSchema)),

	options: oc
		.route({
			method: "GET",
			path: "/vip/options",
			summary: "Locations and Services for a VIP booking",
			description:
				"Active Locations and active Services inside the caller's Scope, each Location with the Service Categories the Scope allows there (null for all). Nationwide roles get everything. Needs bookings.vip:create.",
			tags: ["VIP"],
		})
		.output(VipOptionsSchema),

	slots: oc
		.route({
			method: "GET",
			path: "/vip/slots",
			summary: "Slots for a VIP booking",
			description:
				"A Service's slots at a Location on one Manila date, full ones included, with the VIP daily limit and how many VIP bookings that day already has. Empty with outsideScope true when the Service or Location is outside the caller's Scope. Needs bookings.vip:create.",
			tags: ["VIP"],
		})
		.input(VipSlotsRequestSchema)
		.output(VipSlotsSchema),

	policies: oc
		.route({
			method: "GET",
			path: "/vip/policies",
			summary: "Policies the client accepts",
			description:
				"The written policies the client must read, and may have to accept, for this Service (ADM-9). Needs bookings.vip:create.",
			tags: ["VIP"],
		})
		.input(ApplicablePoliciesRequestSchema)
		.output(z.array(PolicyDocumentSummarySchema)),

	form: oc
		.route({
			method: "GET",
			path: "/vip/form",
			summary: "The questionnaire for a VIP booking",
			description:
				"The Service's active questionnaire (FRM-2), or null when it has none. Needs bookings.vip:create.",
			tags: ["VIP"],
		})
		.input(BookingFormRequestSchema)
		.output(BookingFormSchema.nullable()),

	uploadFormFile: oc
		.route({
			method: "POST",
			path: "/vip/form-uploads",
			summary: "Upload a file answer",
			description:
				"Stores a PDF, JPG or PNG of at most 5 MB for a file question (FRM-2) and returns its fileKey. Needs bookings.vip:create.",
			tags: ["VIP"],
		})
		.input(FormUploadInputSchema)
		.output(FormUploadSchema),

	createBooking: oc
		.route({
			method: "POST",
			path: "/vip/bookings",
			summary: "Create a VIP booking",
			description:
				"Books an existing client into one slot with kind vip, without checking its capacity, and starts the usual payment hold. Refused with 409 once the Location's VIP daily limit (booking.vip_daily_limit) for that day is reached, or when the client already has a booking awaiting payment. The justification is required and audited with the creator and the client. Idempotent. Needs bookings.vip:create.",
			tags: ["VIP"],
		})
		.input(CreateVipBookingSchema)
		.output(BookingSchema),
}
