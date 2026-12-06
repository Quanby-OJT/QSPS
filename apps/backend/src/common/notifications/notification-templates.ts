import type { NotificationTemplate } from "./notification.service"

const messages: Record<NotificationTemplate, [string, string]> = {
	booking_confirmed: [
		"Booking confirmed",
		"Your booking has been recorded. Sign in to view your appointment and payment details.",
	],
	payment_received: [
		"Payment received",
		"We have received your payment. Your electronic receipt and booking QR are attached.",
	],
	payment_received_review: [
		"Payment received",
		"We have received your payment, but it could not be applied to your booking. BOQ staff will review it and contact you. Your electronic receipt is attached.",
	],
	// PAY-6: a second payment for a booking that was already paid. No second
	// receipt is issued, so none is attached.
	payment_duplicate_review: [
		"Payment received",
		"We have received a second payment for a booking that was already paid. BOQ staff will review it and contact you about a refund or a new booking.",
	],
	// PAY-7: the refund was returned to the client outside QSPS.
	refund_settled: [
		"Refund completed",
		"BOQ has returned your payment for this booking. Sign in to view the booking; its electronic receipt now shows it was refunded.",
	],
	// RON-299: the client cancelled a paid booking and asked for a refund.
	refund_requested: [
		"Refund requested",
		"Your booking has been cancelled and we have received your refund request. BOQ will review it; the convenience fee is not refunded. Sign in to follow it.",
	],
	refund_approved: [
		"Refund approved",
		"BOQ has approved your refund request. You will be told when the money has been returned. Sign in to view the booking.",
	],
	refund_rejected: [
		"Refund request not approved",
		"BOQ did not approve your refund request. Sign in to view the booking and the reason.",
	],
	// PAY-7: an approved forfeiture after a no-show (TOR VIII.3).
	booking_forfeited: [
		"Booking forfeited",
		"You did not arrive for your booking, so its payment has been forfeited under the BOQ refund and forfeiture policy. Sign in to view the booking.",
	],
	booking_cancelled: ["Booking cancelled", "Your booking has been cancelled."],
	booking_rescheduled: [
		"Booking rescheduled",
		"Sign in to view your updated appointment schedule.",
	],
	expedite_decision: [
		"Expedite decision available",
		"A decision on your expedite request is available in your account.",
	],
	// BKG-8: staff reinstated a cancelled booking; it awaits payment again.
	booking_reinstated: [
		"Booking reinstated",
		"BOQ has reinstated your booking. Sign in to view it and pay before the new deadline.",
	],
	assessment_returned: ["Assessment returned", "Your assessment requires your attention."],
	assessment_rejected: ["Assessment rejected", "Sign in to view your assessment details."],
	document_ready: ["Document ready", "Your document is ready. Sign in to view or download it."],
	// CRT-8
	document_revoked: [
		"Document revoked",
		"One of your documents has been revoked by BOQ and is no longer valid. Sign in to see your documents.",
	],
	document_reissued: [
		"Document reissued",
		"BOQ has reissued one of your documents with corrected details. The old one is no longer valid. Sign in to view or download the new one.",
	],
	// ADM-10: to staff, about a held configuration change.
	change_request_pending: [
		"Configuration change waiting for approval",
		"A major configuration change is waiting for your approval. Sign in and open Change approvals to review it.",
	],
	change_request_approved: [
		"Configuration change approved",
		"Your configuration change has been approved and is now live. Sign in to see it.",
	],
	change_request_rejected: [
		"Configuration change rejected",
		"Your configuration change was rejected and nothing was changed. Sign in and open Change approvals to see the reason.",
	],
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;")
}

/**
 * The email for one outbox row. `referenceLabel` names what `referenceNumber`
 * is: a Booking reference for clients, a change request for staff (ADM-10).
 */
export function renderNotification(
	template: string,
	referenceNumber: string,
	referenceLabel = "Booking reference"
) {
	if (!Object.hasOwn(messages, template)) {
		throw new Error("Unknown notification template")
	}

	const [title, message] = messages[template as NotificationTemplate]

	return {
		subject: `BOQ QSPS — ${title}`,
		text: `${title}\n\n${message}\n\n${referenceLabel}: ${referenceNumber}`,
		html: `<!doctype html>
<html>
<body style="font-family:Arial,sans-serif">
	<h2>${escapeHtml(title)}</h2>
	<p>${escapeHtml(message)}</p>
	<p>${escapeHtml(referenceLabel)}: ${escapeHtml(referenceNumber)}</p>
</body>
</html>`,
	}
}

/**
 * Push text per event (MOB-5): short, and with nothing personal. The
 * notification adds only the Reference Number.
 */
const pushText: Record<NotificationTemplate, string> = {
	booking_confirmed: "Your booking is confirmed.",
	payment_received: "We received your payment. Your e-Receipt is ready.",
	payment_received_review: "We received your payment. BOQ staff will review it.",
	payment_duplicate_review: "We received a second payment. BOQ staff will contact you.",
	refund_settled: "Your refund has been completed.",
	refund_requested: "We received your refund request. BOQ will review it.",
	refund_approved: "Your refund request was approved.",
	refund_rejected: "Your refund request was not approved.",
	booking_forfeited: "Your booking was forfeited after a no-show.",
	booking_cancelled: "Your booking has been cancelled.",
	booking_rescheduled: "Your appointment has a new schedule.",
	expedite_decision: "There is a decision on your expedite request.",
	booking_reinstated: "BOQ has reinstated your booking. Pay before the new deadline.",
	assessment_returned: "Your assessment needs your attention.",
	assessment_rejected: "Your assessment was not approved.",
	document_ready: "Your document is ready.",
	document_revoked: "One of your documents was revoked.",
	document_reissued: "One of your documents was reissued.",
	// ADM-10: staff templates are email only; these keep the map complete.
	change_request_pending: "A configuration change is waiting for your approval.",
	change_request_approved: "Your configuration change was approved.",
	change_request_rejected: "Your configuration change was rejected.",
}

/** Title and body of a push notification: the event and the Reference Number only. */
export function renderPushNotification(template: string, referenceNumber: string) {
	if (!Object.hasOwn(messages, template)) {
		throw new Error("Unknown notification template")
	}

	const [title] = messages[template as NotificationTemplate]

	return {
		title,
		body: `${pushText[template as NotificationTemplate]} Reference: ${referenceNumber}`,
	}
}
