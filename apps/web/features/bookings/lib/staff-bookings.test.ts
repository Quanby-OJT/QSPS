import { describe, expect, it } from "vitest"

import {
	canMarkPaid,
	canOverrideCancel,
	canReinstate,
	canStaffReschedule,
	reasonReady,
	staffBookingStatusLabel,
	staffCancelReasonLabel,
	staffSlotLabel,
} from "./staff-bookings"

describe("staff booking helpers (BKG-8)", () => {
	it("labels every status", () => {
		expect(staffBookingStatusLabel("pending_payment")).toBe("Awaiting payment")
		expect(staffBookingStatusLabel("cancelled")).toBe("Cancelled")
	})

	it("reschedules only a booked service of an unpaid or paid Booking", () => {
		expect(canStaffReschedule({ status: "paid" }, { status: "booked" })).toBe(true)
		expect(canStaffReschedule({ status: "pending_payment" }, { status: "booked" })).toBe(true)
		expect(canStaffReschedule({ status: "paid" }, { status: "checked_in" })).toBe(false)
		expect(canStaffReschedule({ status: "cancelled" }, { status: "booked" })).toBe(false)
	})

	it("offers the override that fits the status", () => {
		expect(canReinstate({ status: "cancelled" })).toBe(true)
		expect(canReinstate({ status: "paid" })).toBe(false)
		expect(canOverrideCancel({ status: "paid", items: [{ status: "booked" }] } as never)).toBe(true)
		expect(
			canOverrideCancel({
				status: "paid",
				items: [{ status: "booked" }, { status: "checked_in" }],
			} as never)
		).toBe(false)
		expect(canOverrideCancel({ status: "pending_payment", items: [] } as never)).toBe(false)
	})

	// RON-292 (R210): "Mark as paid" only for a Booking still waiting for payment.
	it("offers mark-paid only while the booking awaits payment", () => {
		expect(canMarkPaid({ status: "pending_payment" })).toBe(true)
		expect(canMarkPaid({ status: "paid" })).toBe(false)
		expect(canMarkPaid({ status: "cancelled" })).toBe(false)
		expect(canMarkPaid({ status: "completed" })).toBe(false)
	})

	it("words cancel reasons for staff", () => {
		expect(staffCancelReasonLabel("client_cancelled")).toBe("Cancelled by the client")
		expect(staffCancelReasonLabel("staff_override")).toBe("Cancelled by staff override")
		expect(staffCancelReasonLabel(null)).toBeNull()
	})

	it("needs a reason of five characters or more", () => {
		expect(reasonReady("  ok  ")).toBe(false)
		expect(reasonReady("Typhoon")).toBe(true)
	})

	it("says why a slot cannot be chosen", () => {
		expect(staffSlotLabel({ assignable: true, remaining: 1, capacity: 5 }, false)).toBe(
			"1 place left"
		)
		expect(staffSlotLabel({ assignable: false, remaining: 0, capacity: 5 }, false)).toBe("Full (5)")
		expect(staffSlotLabel({ assignable: false, remaining: 3, capacity: 5 }, false)).toBe(
			"Not available"
		)
		expect(staffSlotLabel({ assignable: false, remaining: 3, capacity: 5 }, true)).toBe(
			"Current slot"
		)
	})
})
