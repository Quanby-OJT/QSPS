import { describe, expect, it } from "vitest"

import {
	StaffBookingLookupSchema,
	StaffBookingSchema,
	StaffOverrideSchema,
	StaffRescheduleSchema,
	StaffRescheduleSlotsRequestSchema,
} from "./staff-bookings.schema.js"
import { staffBookingsContract } from "./staff-bookings.contract.js"

const REASON = "  Slot closed for a typhoon; client agreed by phone  "

describe("Staff booking schemas (BKG-8)", () => {
	it("reads a Reference Number trimmed and in capitals", () => {
		expect(StaffBookingLookupSchema.parse({ referenceNumber: " qsps-261202-ab12cd " })).toEqual({
			referenceNumber: "QSPS-261202-AB12CD",
		})
		expect(StaffBookingLookupSchema.safeParse({ referenceNumber: "QSPS-1" }).success).toBe(false)
	})

	it("needs a reason for every change, trimmed", () => {
		expect(StaffOverrideSchema.parse({ bookingId: "31", reason: REASON })).toEqual({
			bookingId: 31,
			reason: "Slot closed for a typhoon; client agreed by phone",
		})
		expect(StaffOverrideSchema.safeParse({ bookingId: 31, reason: "   ok   " }).success).toBe(false)
		expect(StaffOverrideSchema.safeParse({ bookingId: 31 }).success).toBe(false)
		expect(
			StaffRescheduleSchema.safeParse({ bookingId: 31, bookingItemId: 41, scheduleSlotId: 8 })
				.success
		).toBe(false)
		expect(
			StaffRescheduleSchema.safeParse({
				bookingId: 31,
				bookingItemId: 41,
				scheduleSlotId: 8,
				reason: "x".repeat(501),
			}).success
		).toBe(false)
	})

	// Integration (MIG-3): staff can find an imported booking by its legacy reference.
	it("finds a booking by its legacy reference too", () => {
		expect(StaffBookingLookupSchema.parse({ referenceNumber: " boq-2024-0001 " })).toEqual({
			referenceNumber: "BOQ-2024-0001",
		})
	})

	// RON-292 (R210): "mark paid" is POST /staff/bookings/{bookingId}/mark-paid and needs a reason.
	it("routes mark-paid as a staff override that refuses a missing or blank reason", () => {
		const route = staffBookingsContract.markPaid["~orpc"]
		expect(route.route).toMatchObject({
			method: "POST",
			path: "/staff/bookings/{bookingId}/mark-paid",
		})
		expect(route.inputSchema).toBe(StaffOverrideSchema)
		expect(StaffOverrideSchema.safeParse({ bookingId: 31 }).success).toBe(false)
		expect(StaffOverrideSchema.safeParse({ bookingId: 31, reason: "    " }).success).toBe(false)
	})

	it("reads the slot query from the URL", () => {
		expect(
			StaffRescheduleSlotsRequestSchema.parse({
				bookingId: "31",
				bookingItemId: "41",
				date: "2026-12-03",
			})
		).toEqual({ bookingId: 31, bookingItemId: 41, date: "2026-12-03" })
		expect(
			StaffRescheduleSlotsRequestSchema.safeParse({
				bookingId: "31",
				bookingItemId: "41",
				date: "03/12/2026",
			}).success
		).toBe(false)
	})

	it("accepts a Booking cancelled by staff override", () => {
		const booking = StaffBookingSchema.parse({
			id: 31,
			referenceNumber: "QSPS-261202-AB12CD",
			status: "cancelled",
			kind: "regular",
			clientName: "Juan Dela Cruz",
			clientEmail: null,
			clientMobile: "+639171234567",
			totalCentavos: 50000,
			holdExpiresAt: null,
			cancelReason: "staff_override",
			cancelledAt: "2026-12-02T01:00:00.000Z",
			createdAt: "2026-12-01T01:00:00.000Z",
			items: [],
		})
		expect(booking.cancelledAt).toEqual(new Date("2026-12-02T01:00:00.000Z"))
	})
})
