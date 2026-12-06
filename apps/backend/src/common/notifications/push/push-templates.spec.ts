import { renderPushNotification } from "../notification-templates"
import type { NotificationTemplate } from "../notification.service"

const TEMPLATES: NotificationTemplate[] = [
	"booking_confirmed",
	"payment_received",
	"payment_received_review",
	"payment_duplicate_review",
	"refund_settled",
	"refund_requested",
	"refund_approved",
	"refund_rejected",
	"booking_forfeited",
	"booking_cancelled",
	"booking_rescheduled",
	"expedite_decision",
	"booking_reinstated",
	"assessment_returned",
	"assessment_rejected",
	"document_ready",
	"document_revoked",
	"document_reissued",
]

describe("renderPushNotification (MOB-5)", () => {
	it.each(TEMPLATES)("%s has a title and ends with the Reference Number only", template => {
		const push = renderPushNotification(template, "QSPS-261202-ABC123")
		expect(push.title.length).toBeGreaterThan(0)
		expect(push.body).toMatch(/\. Reference: QSPS-261202-ABC123$/)
		// Short enough to read on a lock screen.
		expect(push.body.length).toBeLessThanOrEqual(120)
	})

	it("refuses an unknown template", () => {
		expect(() => renderPushNotification("nope", "QSPS-1")).toThrow("Unknown notification template")
	})
})
