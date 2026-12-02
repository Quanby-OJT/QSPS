import { z } from "zod"

import { BusinessDateSchema } from "../schedules/schedules.schema.js"
import {
	BookingCancelReasonSchema,
	BookingItemStatusSchema,
	BookingKindSchema,
	BookingStatusSchema,
	REFERENCE_NUMBER_PATTERN,
} from "./bookings.schema.js"

/**
 * Staff reschedule and override (BKG-8, TOR §VIII.3, Annex A). Staff with
 * `bookings.all:read` find a Booking inside their Scope by its Reference
 * Number. With `bookings.all:reschedule` they move an item to another slot
 * outside the client's limits; with `bookings.all:override` they reinstate a
 * cancelled Booking or cancel a paid one. Every action needs a reason.
 */

const dateField = z.union([z.date(), z.string()]).transform(value => new Date(value))

export const MIN_STAFF_REASON_LENGTH = 5
export const MAX_STAFF_REASON_LENGTH = 500

const reasonField = z
	.string()
	.trim()
	.min(MIN_STAFF_REASON_LENGTH, "Give a reason")
	.max(MAX_STAFF_REASON_LENGTH, `Keep the reason under ${MAX_STAFF_REASON_LENGTH} characters`)

export const StaffBookingLookupSchema = z.object({
	referenceNumber: z
		.string()
		.trim()
		.toUpperCase()
		.regex(REFERENCE_NUMBER_PATTERN, "Enter a Reference Number like QSPS-261202-AB12CD"),
})

export const StaffBookingItemSchema = z.object({
	id: z.number().int().positive(),
	serviceId: z.number().int().positive(),
	serviceName: z.string(),
	locationId: z.number().int().positive(),
	locationName: z.string(),
	status: BookingItemStatusSchema,
	feeCentavos: z.number().int().min(0),
	scheduleSlotId: z.number().int().positive(),
	startsAt: dateField,
	endsAt: dateField,
	/** The slot is disabled or its date is blocked (SCH-2): a reason to move it. */
	slotDisabled: z.boolean(),
	/** Client reschedules used (BKG-5); staff moves do not count. */
	rescheduleCount: z.number().int().min(0),
})

export const StaffBookingSchema = z.object({
	id: z.number().int().positive(),
	referenceNumber: z.string(),
	status: BookingStatusSchema,
	kind: BookingKindSchema,
	clientName: z.string(),
	/** Null for a mobile-only client (PRC-2b). */
	clientEmail: z.string().nullable(),
	clientMobile: z.string().nullable(),
	totalCentavos: z.number().int().min(0),
	holdExpiresAt: dateField.nullable(),
	cancelReason: BookingCancelReasonSchema.nullable(),
	cancelledAt: dateField.nullable(),
	createdAt: dateField,
	items: z.array(StaffBookingItemSchema),
})

export const StaffBookingIdSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
})

/** Slots of the item's Service and Location on one Manila date. */
export const StaffRescheduleSlotsRequestSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
	bookingItemId: z.coerce.number().int().positive(),
	date: BusinessDateSchema,
})

export const StaffSlotSchema = z.object({
	id: z.number().int().positive(),
	startsAt: dateField,
	endsAt: dateField,
	capacity: z.number().int().min(0),
	bookedCount: z.number().int().min(0),
	remaining: z.number().int(),
	/** Open, not started, not full, and not the item's current slot. */
	assignable: z.boolean(),
})

export const StaffRescheduleSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
	bookingItemId: z.coerce.number().int().positive(),
	scheduleSlotId: z.number().int().positive(),
	reason: reasonField,
})

export const StaffOverrideSchema = z.object({
	bookingId: z.coerce.number().int().positive(),
	reason: reasonField,
})

export type StaffBookingLookup = z.infer<typeof StaffBookingLookupSchema>
export type StaffBookingItem = z.infer<typeof StaffBookingItemSchema>
export type StaffBooking = z.infer<typeof StaffBookingSchema>
export type StaffRescheduleSlotsRequest = z.infer<typeof StaffRescheduleSlotsRequestSchema>
export type StaffSlot = z.infer<typeof StaffSlotSchema>
export type StaffRescheduleInput = z.infer<typeof StaffRescheduleSchema>
export type StaffOverrideInput = z.infer<typeof StaffOverrideSchema>
