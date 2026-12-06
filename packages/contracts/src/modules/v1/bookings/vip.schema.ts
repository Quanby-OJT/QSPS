import { z } from "zod"

import { LocationSchema } from "../locations/locations.schema.js"
import { BusinessDateSchema } from "../schedules/schedules.schema.js"
import { ServiceSchema } from "../services/services.schema.js"
import { BookingItemFormInputSchema } from "./bookings.schema.js"

/**
 * VIP Bookings (BKG-7, TOR §VIII.3). Staff with `bookings.vip:create` book an
 * existing client into a slot regardless of its capacity, within their Scope
 * and the Location's `booking.vip_daily_limit` for that day, stating why.
 * Payment rules are unchanged: the Booking awaits payment like any other.
 */

const dateField = z.union([z.date(), z.string()]).transform(value => new Date(value))

export const MIN_VIP_JUSTIFICATION_LENGTH = 10
export const MAX_VIP_JUSTIFICATION_LENGTH = 1000

/** One Service at one Location on one Manila date. */
export const VipSlotsRequestSchema = z.object({
	serviceId: z.coerce.number().int().positive(),
	locationId: z.coerce.number().int().positive(),
	date: BusinessDateSchema,
})

export const VipSlotSchema = z.object({
	id: z.number().int().positive(),
	startsAt: dateField,
	endsAt: dateField,
	capacity: z.number().int().min(0),
	bookedCount: z.number().int().min(0),
	/** Places left; 0 or less means the VIP Booking goes over capacity. */
	remaining: z.number().int(),
	/** Disabled or blocked slots, and slots that have started, cannot be chosen. */
	assignable: z.boolean(),
})

export const VipSlotsSchema = z.object({
	/** YYYY-MM-DD */
	date: z.string(),
	/** Policy booking.vip_daily_limit. */
	dailyLimit: z.number().int().min(0),
	/** VIP Bookings still in force at this Location on this date. */
	used: z.number().int().min(0),
	/** Empty when the Service or Location is outside the caller's Scope. */
	slots: z.array(VipSlotSchema),
	/**
	 * True when the Service (or its Service Category) and the Location together
	 * fall outside the caller's Scope, or the Service does not exist. `slots` is
	 * then empty; false means the day simply has no slots (or has some).
	 */
	outsideScope: z.boolean(),
})

/**
 * One Location the caller may book VIP into, with the Service Categories their
 * Scope allows there: null means every category (a "all categories" Scope row,
 * or nationwide).
 */
export const VipLocationOptionSchema = LocationSchema.extend({
	serviceCategoryIds: z.array(z.number().int().positive()).nullable(),
})

/**
 * The choices for a VIP booking inside the caller's Scope (ADM-2): active
 * Locations and active Services. A Service is listed when some Scope row
 * covers its category; pick it at a Location whose `serviceCategoryIds` is
 * null or holds the Service's category.
 */
export const VipOptionsSchema = z.object({
	locations: z.array(VipLocationOptionSchema),
	services: z.array(ServiceSchema),
})

export const CreateVipBookingSchema = z.object({
	clientId: z.string().min(1),
	scheduleSlotId: z.number().int().positive(),
	justification: z
		.string()
		.trim()
		.min(
			MIN_VIP_JUSTIFICATION_LENGTH,
			`State why this VIP booking is needed in at least ${MIN_VIP_JUSTIFICATION_LENGTH} characters`
		)
		.max(
			MAX_VIP_JUSTIFICATION_LENGTH,
			`Keep the justification under ${MAX_VIP_JUSTIFICATION_LENGTH} characters`
		),
	/** FRM-2: required when the Service has an active questionnaire. */
	form: BookingItemFormInputSchema.optional(),
	/** ADM-9: the policy versions the client accepted. */
	acceptedPolicyDocumentIds: z
		.array(z.number().int().positive())
		.max(100)
		.default([])
		.transform(ids => [...new Set(ids)]),
})

export type VipSlotsRequest = z.infer<typeof VipSlotsRequestSchema>
export type VipSlot = z.infer<typeof VipSlotSchema>
export type VipSlots = z.infer<typeof VipSlotsSchema>
export type VipLocationOption = z.infer<typeof VipLocationOptionSchema>
export type VipOptions = z.infer<typeof VipOptionsSchema>
export type CreateVipBookingInput = z.infer<typeof CreateVipBookingSchema>
