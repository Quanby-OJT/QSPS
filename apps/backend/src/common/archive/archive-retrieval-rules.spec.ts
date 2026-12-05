import {
	archiveFiltersForRecord,
	matchesNotification,
	matchesPaymentEvent,
	toArchivedNotification,
	toArchivedPaymentEvent,
} from "./archive-retrieval-rules"

const notification = toArchivedNotification({
	id: 41,
	userId: "client-1",
	channel: "email",
	template: "booking_confirmed",
	payload: { referenceNumber: "QSPS-260115-AB12CD" },
	status: "sent",
	attempts: 1,
	dedupeKey: "booking_confirmed:31",
	// 15 Jan 2026, 08:30 in Manila.
	createdAt: "2026-01-15T00:30:00.000Z",
})

const paymentEvent = toArchivedPaymentEvent({
	id: 7,
	paymentId: 12,
	providerCode: "fake",
	providerEventId: "evt_123",
	payload: { status: "paid" },
	signatureValid: true,
	processedAt: "2026-01-15T00:31:00.000Z",
	createdAt: "2026-01-15T00:30:30.000Z",
})

describe("archive retrieval rules (RON-244)", () => {
	it("turns archive JSON back into entries with dates", () => {
		expect(notification.createdAt).toEqual(new Date("2026-01-15T00:30:00.000Z"))
		expect(paymentEvent.processedAt).toEqual(new Date("2026-01-15T00:31:00.000Z"))
	})

	it("matches by Manila date range, both ends included", () => {
		expect(matchesNotification(notification, { from: "2026-01-15", to: "2026-01-15" })).toBe(true)
		expect(matchesNotification(notification, { from: "2026-01-16" })).toBe(false)
		expect(matchesPaymentEvent(paymentEvent, { to: "2026-01-14" })).toBe(false)
	})

	it("finds a notification by booking reference in the payload, user or template", () => {
		expect(matchesNotification(notification, { reference: "qsps-260115-ab12cd" })).toBe(true)
		expect(matchesNotification(notification, { reference: "client-1" })).toBe(true)
		expect(matchesNotification(notification, { reference: "booking_confirmed" })).toBe(true)
		expect(matchesNotification(notification, { reference: "QSPS-999999-ZZZZZZ" })).toBe(false)
	})

	it("finds a payment event by provider event id, payment id or provider", () => {
		expect(matchesPaymentEvent(paymentEvent, { reference: "evt_123" })).toBe(true)
		expect(matchesPaymentEvent(paymentEvent, { reference: "12" })).toBe(true)
		expect(matchesPaymentEvent(paymentEvent, { reference: "gcash" })).toBe(false)
	})

	it("records only the filters that were given", () => {
		expect(archiveFiltersForRecord({ from: "2026-01-01", reference: "evt" })).toEqual({
			from: "2026-01-01",
			reference: "evt",
		})
	})
})
