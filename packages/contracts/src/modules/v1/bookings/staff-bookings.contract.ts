import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	StaffBookingLookupSchema,
	StaffBookingSchema,
	StaffOverrideSchema,
	StaffRescheduleSchema,
	StaffRescheduleSlotsRequestSchema,
	StaffSlotSchema,
} from "./staff-bookings.schema.js"

/**
 * BKG-8: staff reschedule and override. Without the route's key RbacGuard
 * answers 403 and audits the denial; a Booking outside the caller's Scope
 * answers 404 and the attempt is audited as denied.
 */
export const staffBookingsContract = {
	lookup: oc
		.route({
			method: "GET",
			path: "/staff/bookings",
			summary: "Find a booking by Reference Number",
			description:
				"The Booking with its client, items and slots, when every item is inside the caller's Scope. Needs bookings.all:read.",
			tags: ["Staff bookings"],
		})
		.input(StaffBookingLookupSchema)
		.output(StaffBookingSchema),

	slots: oc
		.route({
			method: "GET",
			path: "/staff/bookings/{bookingId}/items/{bookingItemId}/slots",
			summary: "Slots to move a booked service to",
			description:
				"The item's Service and Location slots on one Manila date, with the places left. Needs bookings.all:reschedule.",
			tags: ["Staff bookings"],
		})
		.input(StaffRescheduleSlotsRequestSchema)
		.output(z.array(StaffSlotSchema)),

	reschedule: oc
		.route({
			method: "POST",
			path: "/staff/bookings/{bookingId}/items/{bookingItemId}/reschedule",
			summary: "Move a booked service as staff",
			description:
				"Moves one booked item of a pending_payment or paid Booking to another open, not started, not full slot of the same Service and Location, regardless of the client's reschedule limit and notice period. The reason is required. Audited with before and after; the client is notified. Needs bookings.all:reschedule.",
			tags: ["Staff bookings"],
		})
		.input(StaffRescheduleSchema)
		.output(StaffBookingSchema),

	reinstate: oc
		.route({
			method: "POST",
			path: "/staff/bookings/{bookingId}/reinstate",
			summary: "Reinstate a cancelled booking",
			description:
				"Override: a cancelled Booking awaits payment again with a new hold, and its items take their places back (a slot may go over capacity). Refused when a slot is closed or started, the client has another unpaid booking, or a payment already succeeded. The reason is required. Audited; the client is notified. Needs bookings.all:override.",
			tags: ["Staff bookings"],
		})
		.input(StaffOverrideSchema)
		.output(StaffBookingSchema),

	cancel: oc
		.route({
			method: "POST",
			path: "/staff/bookings/{bookingId}/cancel",
			summary: "Cancel a paid booking",
			description:
				"Override: cancels a paid Booking whose services have not been checked in (cancel_reason staff_override) and releases its places. Refunding is PAY-7's. The reason is required. Audited; the client is notified. Needs bookings.all:override.",
			tags: ["Staff bookings"],
		})
		.input(StaffOverrideSchema)
		.output(StaffBookingSchema),

	markPaid: oc
		.route({
			method: "POST",
			path: "/staff/bookings/{bookingId}/mark-paid",
			summary: "Mark a booking paid by hand",
			description:
				"Override (RON-292, R210): a Booking still waiting for payment is paid with a manual Payment (provider and channel manual, never simulated) for its total, confirmed through the normal payment path, so the Booking becomes paid, the e-Receipt is issued and the client is notified. Refused with 409 when the Booking is already paid (no second payment) or in another state that cannot be paid. The reason is required. Audited with the actor, reason and old and new status. Needs bookings.all:override.",
			tags: ["Staff bookings"],
		})
		.input(StaffOverrideSchema)
		.output(StaffBookingSchema),
}
