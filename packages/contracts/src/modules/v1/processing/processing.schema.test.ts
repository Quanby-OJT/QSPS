import { describe, expect, it } from "vitest"

import {
	ApprovalQueueRequestSchema,
	BookingItemIdParamSchema,
	CheckInSchema,
	DecideApprovalSchema,
	MAX_CORRECTIONS,
	MIN_OVERRIDE_REASON_LENGTH,
	OverrideItemSchema,
	ProcessingQueueRequestSchema,
	RecordAssessmentSchema,
	ResolveSyncOperationSchema,
	SyncOperationSchema,
} from "./processing.schema.js"

describe("CheckInSchema", () => {
	it("accepts a scanned or typed Reference Number, trimming and upper-casing it", () => {
		expect(CheckInSchema.parse({ referenceNumber: "  qsps-261117-ab12cd\n" })).toEqual({
			referenceNumber: "QSPS-261117-AB12CD",
		})
	})

	it("accepts the legacy reference of an imported booking (MIG-3), upper-cased", () => {
		expect(CheckInSchema.parse({ referenceNumber: " boq-2024-0001 " })).toEqual({
			referenceNumber: "BOQ-2024-0001",
		})
	})

	it("rejects anything that is not a Reference Number", () => {
		expect(CheckInSchema.safeParse({ referenceNumber: "12345" }).success).toBe(false)
		expect(CheckInSchema.safeParse({ referenceNumber: "" }).success).toBe(false)
	})
})

describe("ProcessingQueueRequestSchema", () => {
	it("defaults to today when no date is sent", () => {
		expect(ProcessingQueueRequestSchema.parse({})).toEqual({})
	})

	it("accepts a Manila business date and rejects other formats", () => {
		expect(ProcessingQueueRequestSchema.parse({ date: "2026-11-18" })).toEqual({
			date: "2026-11-18",
		})
		expect(ProcessingQueueRequestSchema.safeParse({ date: "11/18/2026" }).success).toBe(false)
	})
})

describe("BookingItemIdParamSchema", () => {
	it("reads the id from the path as a number", () => {
		expect(BookingItemIdParamSchema.parse({ bookingItemId: "44" })).toEqual({ bookingItemId: 44 })
	})
})

describe("RecordAssessmentSchema", () => {
	it("clears without a note and fills in empty defaults", () => {
		expect(RecordAssessmentSchema.parse({ bookingItemId: 44, outcome: "cleared" })).toEqual({
			bookingItemId: 44,
			outcome: "cleared",
			notes: "",
			corrections: {},
		})
	})

	it.each(["returned", "rejected"])("needs a note to mark an item %s", outcome => {
		const result = RecordAssessmentSchema.safeParse({ bookingItemId: 44, outcome, notes: "  " })
		expect(result.success).toBe(false)
	})

	it("keeps the corrections staff recorded", () => {
		expect(
			RecordAssessmentSchema.parse({
				bookingItemId: 44,
				outcome: "returned",
				notes: "Birth date does not match the passport",
				corrections: { birthDate: "1990-02-01" },
			}).corrections
		).toEqual({ birthDate: "1990-02-01" })
	})

	it("rejects an unknown outcome and too many corrections", () => {
		expect(
			RecordAssessmentSchema.safeParse({ bookingItemId: 44, outcome: "approved" }).success
		).toBe(false)
		const corrections = Object.fromEntries(
			Array.from({ length: MAX_CORRECTIONS + 1 }, (_, index) => [`field${index}`, "x"])
		)
		expect(
			RecordAssessmentSchema.safeParse({ bookingItemId: 44, outcome: "cleared", corrections })
				.success
		).toBe(false)
	})

	it("records a medical exemption, but not together with the vaccination details (CRT-3)", () => {
		const exemption = {
			reason: "Egg allergy",
			physicianName: "Dr. Santos",
			validFrom: "2026-11-19",
		}
		const document = { batchNumber: "YF-24A", vaccinatorName: "Dr. Reyes", validFrom: "2026-11-19" }
		expect(
			RecordAssessmentSchema.parse({ bookingItemId: 44, outcome: "cleared", exemption }).exemption
		).toMatchObject({ reason: "Egg allergy", validUntil: null })
		expect(
			RecordAssessmentSchema.safeParse({
				bookingItemId: 44,
				outcome: "cleared",
				exemption,
				document,
			}).success
		).toBe(false)
	})
})

describe("ApprovalQueueRequestSchema (PRC-3)", () => {
	it("shows the pending items by default", () => {
		expect(ApprovalQueueRequestSchema.parse({})).toEqual({ view: "pending" })
	})

	it("accepts the rejected view and refuses others", () => {
		expect(ApprovalQueueRequestSchema.parse({ view: "rejected" })).toEqual({ view: "rejected" })
		expect(ApprovalQueueRequestSchema.safeParse({ view: "cleared" }).success).toBe(false)
	})
})

describe("Offline sync schemas (OFF-2)", () => {
	const opId = "11111111-1111-4111-8111-111111111111"

	it("requires an operation ID and capture timestamp and defaults dependencies", () => {
		expect(
			SyncOperationSchema.parse({
				clientOpId: opId,
				capturedAt: "2026-12-01T01:00:00.000Z",
				kind: "assessment",
				payload: { bookingItemId: 44 },
			})
		).toMatchObject({ clientOpId: opId, dependsOn: [], kind: "assessment" })
		expect(
			SyncOperationSchema.safeParse({
				clientOpId: "not-an-id",
				capturedAt: "yesterday",
				kind: "assessment",
				payload: {},
			}).success
		).toBe(false)
	})

	it("requires a changed payload when retrying, and a reason for either resolution", () => {
		expect(
			ResolveSyncOperationSchema.safeParse({
				clientOpId: opId,
				action: "retry",
				reason: "Use another slot",
			}).success
		).toBe(false)
		expect(
			ResolveSyncOperationSchema.parse({
				clientOpId: opId,
				action: "retry",
				reason: "Use another slot",
				retryChanges: { scheduleSlotId: 99 },
			}).action
		).toBe("retry")
		expect(
			ResolveSyncOperationSchema.safeParse({
				clientOpId: opId,
				action: "discard",
				reason: " ",
			}).success
		).toBe(false)
	})
})

describe("DecideApprovalSchema (PRC-3)", () => {
	it("approves without a note", () => {
		expect(DecideApprovalSchema.parse({ bookingItemId: "44", decision: "approve" })).toEqual({
			bookingItemId: 44,
			decision: "approve",
			notes: "",
		})
	})

	it("needs a note to send an item back", () => {
		expect(
			DecideApprovalSchema.safeParse({ bookingItemId: 44, decision: "return", notes: "  " }).success
		).toBe(false)
		expect(
			DecideApprovalSchema.parse({
				bookingItemId: 44,
				decision: "return",
				notes: "Check the batch number",
			}).notes
		).toBe("Check the batch number")
	})

	it("refuses an unknown decision", () => {
		expect(DecideApprovalSchema.safeParse({ bookingItemId: 44, decision: "reject" }).success).toBe(
			false
		)
	})
})

describe("OverrideItemSchema (PRC-3)", () => {
	it("needs a real reason", () => {
		expect(OverrideItemSchema.safeParse({ bookingItemId: 44 }).success).toBe(false)
		expect(OverrideItemSchema.safeParse({ bookingItemId: 44, reason: "ok" }).success).toBe(false)
		expect(
			OverrideItemSchema.safeParse({
				bookingItemId: 44,
				reason: "x".repeat(MIN_OVERRIDE_REASON_LENGTH - 1),
			}).success
		).toBe(false)
	})

	it("keeps a trimmed reason", () => {
		expect(
			OverrideItemSchema.parse({ bookingItemId: 44, reason: "  Exemption letter verified  " })
		).toEqual({ bookingItemId: 44, reason: "Exemption letter verified" })
	})
})
