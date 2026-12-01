import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	KioskBookingProofSchema,
	KioskBookingSchema,
	KioskCheckoutSchema,
	KioskDeviceInputSchema,
	KioskDeviceListSchema,
	KioskDeviceRowSchema,
	KioskDeviceSchema,
	KioskIdParamSchema,
	KioskPayInputSchema,
	KioskPaymentStatusInputSchema,
	KioskPaymentStatusSchema,
	RegisterKioskSchema,
	RegisteredKioskSchema,
} from "./kiosks.schema.js"

/**
 * The kiosk screen's routes (PAY-9). No user session: each call carries the
 * kiosk's device token, and every call about a Booking carries the Reference
 * Number and the client's birth date again, so the kiosk can only ever act
 * for that Booking's owner and only to pay it. POST throughout, so the token
 * and birth date never appear in a URL or an access log.
 */
export const kioskContract = {
	device: oc
		.route({
			method: "POST",
			path: "/kiosk/device",
			summary: "Check this kiosk",
			description:
				"Answers the kiosk's name and Location when the device token belongs to an active kiosk; 401 otherwise (unregistered or revoked).",
			tags: ["Kiosk"],
		})
		.input(KioskDeviceInputSchema)
		.output(KioskDeviceSchema),
	lookup: oc
		.route({
			method: "POST",
			path: "/kiosk/lookup",
			summary: "Find an unpaid booking at the kiosk",
			description:
				"Reference Number plus the client's birth date. Only a pending_payment Booking is found; anything else answers the same 404, and a mismatch is audited. Rate limited.",
			tags: ["Kiosk"],
		})
		.input(KioskBookingProofSchema)
		.output(KioskBookingSchema),
	pay: oc
		.route({
			method: "POST",
			path: "/kiosk/payments",
			summary: "Pay a booking at the kiosk",
			description:
				"Starts an e-wallet or card payment for the Booking's owner through the same checkout as online payment (PaymentService.create), returning to the kiosk screen. Rate limited.",
			tags: ["Kiosk"],
		})
		.input(KioskPayInputSchema)
		.output(KioskCheckoutSchema),
	status: oc
		.route({
			method: "POST",
			path: "/kiosk/payments/status",
			summary: "Read a kiosk payment's status",
			description:
				"Polled by the kiosk's return screen until the provider's notification is processed. Read-only.",
			tags: ["Kiosk"],
		})
		.input(KioskPaymentStatusInputSchema)
		.output(KioskPaymentStatusSchema),
}

/** Registering and revoking kiosks: `settings.payment-channels:manage`. */
export const kioskDevicesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/settings/kiosks",
			summary: "List kiosks",
			tags: ["Kiosk"],
		})
		.input(z.object({}))
		.output(KioskDeviceListSchema),
	register: oc
		.route({
			method: "POST",
			path: "/settings/kiosks",
			summary: "Register a kiosk",
			description:
				"Creates a kiosk at a Location and returns its device token once; only the token's hash is stored. Audited.",
			tags: ["Kiosk"],
		})
		.input(RegisterKioskSchema)
		.output(RegisteredKioskSchema),
	revoke: oc
		.route({
			method: "POST",
			path: "/settings/kiosks/{id}/revoke",
			summary: "Revoke a kiosk",
			description: "The kiosk is refused from its next request. Audited.",
			tags: ["Kiosk"],
		})
		.input(KioskIdParamSchema)
		.output(KioskDeviceRowSchema),
}
