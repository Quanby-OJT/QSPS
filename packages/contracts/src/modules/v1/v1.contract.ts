import { oc } from "@orpc/contract"

import { announcementsContract } from "./announcements/announcements.contract.js"
import { archiveContract } from "./archive/archive.contract.js"
import { bookingsContract } from "./bookings/bookings.contract.js"
import { expediteContract } from "./bookings/expedite.contract.js"
import { staffBookingsContract } from "./bookings/staff-bookings.contract.js"
import { vipContract } from "./bookings/vip.contract.js"
import { walkInContract } from "./bookings/walk-in.contract.js"
import { certificatesContract } from "./certificates/certificates.contract.js"
import { changeRequestsContract } from "./change-requests/change-requests.contract.js"
import { demoSmsContract } from "./demo-sms/demo-sms.contract.js"
import { formsContract } from "./forms/forms.contract.js"
import { healthContract } from "./health/health.contract.js"
import { locationsContract } from "./locations/locations.contract.js"
import { meContract } from "./me/me.contract.js"
import { importsContract } from "./migration/imports.contract.js"
import { turnoverContract } from "./migration/turnover.contract.js"
import { mobileContract } from "./mobile/mobile.contract.js"
import { cashierContract } from "./payments/cashier.contract.js"
import {
	collectionReportsContract,
	myCollectionsContract,
} from "./payments/collection-reports.contract.js"
import { kioskContract, kioskDevicesContract } from "./payments/kiosks.contract.js"
import { paymentExceptionsContract } from "./payments/payment-exceptions.contract.js"
import { paymentChannelsContract, paymentsContract } from "./payments/payments.contract.js"
import { refundRequestsContract } from "./payments/refund-requests.contract.js"
import { policiesContract } from "./policies/policies.contract.js"
import { policyDocumentsContract } from "./policies/policy-documents.contract.js"
import { processingContract } from "./processing/processing.contract.js"
import { rbacContract } from "./rbac/rbac.contract.js"
import { reportsContract } from "./reports/reports.contract.js"
import { schedulesContract } from "./schedules/schedules.contract.js"
import { servicesContract } from "./services/services.contract.js"
import { supportContract } from "./support/support.contract.js"
import { demoCheckoutContract } from "./payments/demo-checkout.contract.js"
import { settlementContract } from "./payments/settlement.contract.js"

/**
 * V1 contract router for the versioned service API.
 * Assembles all v1 feature contracts and applies the /v1 prefix
 */
export const v1Contract = oc.prefix("/v1").router(
	oc.router({
		announcements: announcementsContract,
		// RON-244: archived notification and payment event retrieval.
		archive: archiveContract,
		bookings: bookingsContract,
		certificates: certificatesContract,
		// ADM-10: major configuration changes held for Super Admin approval.
		changeRequests: changeRequestsContract,
		// RON-289: Demo SMS inbox (DEMO_MODE only).
		demoSms: demoSmsContract,
		// BKG-6: expedite requests and their approval.
		expedite: expediteContract,
		// BKG-7: VIP bookings.
		vip: vipContract,
		// BKG-8: staff reschedule and override.
		staffBookings: staffBookingsContract,
		health: healthContract,
		locations: locationsContract,
		me: meContract,
		// MIG-1: legacy import batches.
		migration: importsContract,
		// MIG-6: turnover exports.
		turnover: turnoverContract,
		forms: formsContract,
		payments: paymentsContract,
		paymentChannels: paymentChannelsContract,
		cashier: cashierContract,
		paymentExceptions: paymentExceptionsContract,
		// PAY-7: refund and forfeiture requests.
		refundRequests: refundRequestsContract,
		// PAY-9: self-service payment kiosks.
		kiosk: kioskContract,
		kioskDevices: kioskDevicesContract,
		// PAY-10: closing the day's collections and recording deposits.
		myCollections: myCollectionsContract,
		collectionReports: collectionReportsContract,
		policies: policiesContract,
		policyDocuments: policyDocumentsContract,
		processing: processingContract,
		rbac: rbacContract,
		reports: reportsContract,
		schedules: schedulesContract,
		services: servicesContract,
		support: supportContract,
		mobile: mobileContract,
		// PRC-2: walk-in clients booked by a Processing Officer.
		walkIn: walkInContract,
		// RON-285: mock checkout of the demo gateways (404 while DEMO_MODE is off).
		demoCheckout: demoCheckoutContract,
		// RON-287: settlement files and reconciliation.
		settlements: settlementContract,
	})
)

export type V1Contract = typeof v1Contract
