import { randomBytes } from "node:crypto"
import { and, eq, inArray, like, sql } from "drizzle-orm"

import {
	assessments,
	bookingItems,
	bookings,
	cashierSessions,
	changeRequests,
	collectionReports,
	deposits,
	documents,
	documentSequences,
	expediteRequests,
	locations,
	notifications,
	paymentChannels,
	paymentEvents,
	payments,
	policyAcceptances,
	policyDocuments,
	receipts,
	refundRequests,
	scheduleSlots,
	services,
} from "../schema.js"
import { writeSeedAuditEntries, type SeedAuditEntry } from "./audit.js"
import type { SeedContext, SeedModule, SeedTx } from "./context.js"
import {
	buildSeedPayment,
	DEMO_CHANNEL_PROVIDERS,
	seedTransactionNumber,
	type SeedPaymentStatus,
} from "./payments.js"
import { SeedRandom, stableReferenceSuffix } from "./random.js"
import {
	BASE_ADMIN_ID,
	DEMO_LOCATION_CODES,
	DEMO_POLICY_KEYS,
	DEMO_POLICY_VALUES,
	DEMO_SERVICES,
	SLOT_HOURS,
	specialSlotDay,
} from "./reference.js"
import {
	addDays,
	isoDate,
	manilaDayOf,
	manilaTime,
	weekday,
	yymmdd,
	type ManilaDay,
} from "./time.js"
import { DEMO_CLIENTS, DEMO_STAFF, DEMO_STAFF_IDS, HISTORY_CLIENTS } from "./users.js"

/**
 * RON-283: realistic history over the last 13 months at Manila, Cebu, Davao
 * and Clark, plus the queues a demo needs today. TOR: R014 (partial),
 * R033-R051, R057-R060, R088-R090, R094-R099, R106, R107, R109, R115, R124,
 * R128, R132-R142, R173, R209, R217, R221, R232-R237.
 *
 * Written straight into the tables (not through the services), with the same
 * formats the services use: QSPS-YYMMDD-XXXXXX references, QSPS-R receipt
 * numbers, PREFIX-LOC-YYYY-NNNNNN document numbers with their sequences moved
 * on, 22-character verification tokens, and an audit trail that verifies.
 * Every payment is built by `buildSeedPayment`.
 *
 * Generated once: when seeded bookings already exist the module skips, so a
 * re-run never duplicates history (dates are relative to the first run).
 */

const HISTORY_DAYS = 395
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

type BookingStatus = NonNullable<(typeof bookings.$inferInsert)["status"]>
type BookingKind = NonNullable<(typeof bookings.$inferInsert)["kind"]>
type ItemStatus = NonNullable<(typeof bookingItems.$inferInsert)["status"]>
type CancelReason = NonNullable<(typeof bookings.$inferInsert)["cancelReason"]>
export type GatewayChannel = "gcash" | "maya" | "card" | "linkbiz"
type Tender = "cash" | "card" | "check"

const GATEWAY_CHANNEL_NAMES: Record<GatewayChannel, string> = {
	gcash: "GCash",
	maya: "Maya",
	card: "Visa / Mastercard",
	linkbiz: "Landbank Link.Biz",
}
const TENDER_NAMES: Record<Tender, string> = { cash: "Cash", card: "Card", check: "Check" }

/** Document-type registry prefixes (apps/backend certificates/document-types/registry.ts). */
const DOCUMENT_PREFIXES: Record<string, string> = {
	"icv-record": "ICV",
	"pe-medical-certificate": "PEM",
	"sanitary-permit": "SPM",
	"food-safety-training": "FST",
	"water-analysis-certificate": "WAC",
}

/** Item statuses that mean the client came (a document can follow). */
const PROCESSED_ITEM_STATUSES: readonly ItemStatus[] = [
	"checked_in",
	"in_assessment",
	"returned",
	"cleared",
	"pending_head_approval",
	"issued",
	"rejected",
]
/** Booking statuses that keep their place in the slot. */
const PLACE_HOLDING: readonly BookingStatus[] = [
	"pending_payment",
	"paid",
	"completed",
	"refund_requested",
	"forfeited",
]

interface ServiceInfo {
	id: number
	code: string
	name: string
	feeCentavos: number
	documentType: string | null
	capacity: number
}

interface PersonInfo {
	id: string
	name: string
	email: string
	birthDate: string | null
	gender: string | null
}

export interface ItemPlan {
	serviceCode: string
	startsAt: Date
	status: ItemStatus
	/** RON-294: the item was moved to `startsAt` from this slot (one reschedule). */
	rescheduled?: { fromStartsAt: Date; at: Date; by: "client" | "staff"; staffId?: string }
}

export interface PaymentPlan {
	kind: "onsite" | "gateway"
	channel?: GatewayChannel
	status: SeedPaymentStatus
	at: Date
	collectedBy?: string
	tender?: Tender
	needsReview?: boolean
	review?: {
		resolution: "rebooked" | "refund_requested"
		note: string
		at: Date
		rebookedBookingKey?: string
	}
}

export interface RefundPlan {
	kind: "refund" | "forfeiture"
	status: "requested" | "approved" | "settled" | "rejected"
	at: Date
	reason: string
	/** Ties the request to the booking's first succeeded payment. */
	onPayment?: boolean
}

export interface BookingPlan {
	key: string
	createdAt: Date
	clientId: string
	createdBy: string
	kind: BookingKind
	status: BookingStatus
	locationCode: string
	items: ItemPlan[]
	payOnsite?: boolean
	holdExpiresAt?: Date | null
	cancelReason?: CancelReason
	cancelledAt?: Date
	vipJustification?: string
	payments: PaymentPlan[]
	refund?: RefundPlan
	expedite?: {
		serviceCode: string
		requestedDate: ManilaDay
		reason: string
		decision: "pending" | "approved" | "rejected"
		decidedAt?: Date
	}
	revokeDocuments?: boolean
}

interface WrittenPayment {
	id: number
	status: SeedPaymentStatus
	kind: "onsite" | "gateway"
	collectedBy: string | null
	tender: Tender | null
	amount: number
	issuedAt: Date | null
	locationCode: string
}

export interface Run {
	tx: SeedTx
	now: Date
	today: ManilaDay
	rng: SeedRandom
	services: Map<string, ServiceInfo>
	locationIds: Map<string, number>
	locationNames: Map<string, string>
	people: Map<string, PersonInfo>
	slotIds: Map<string, number>
	slotIncrements: Map<number, number>
	documentNumbers: Map<string, number>
	acceptanceDocs: Array<{ id: number; effectiveFrom: string; withdrawn: boolean }>
	bookingIdByKey: Map<string, number>
	writtenPayments: WrittenPayment[]
	audit: SeedAuditEntry[]
	sampleTokens: { valid?: string; revoked?: string; validNumber?: string; revokedNumber?: string }
	revokeNextDocument: boolean
	counts: { bookings: number; documents: number; notifications: number }
}

function token(): string {
	return randomBytes(16).toString("base64url")
}

function officerFor(locationCode: string): string {
	if (locationCode === "MNL") return DEMO_STAFF_IDS.processingMnl
	if (locationCode === "CEB") return DEMO_STAFF_IDS.processingMnlCeb
	return BASE_ADMIN_ID
}

function cashierFor(locationCode: string): string {
	return (
		DEMO_STAFF_IDS.cashierByLocation[
			locationCode as keyof typeof DEMO_STAFF_IDS.cashierByLocation
		] ?? DEMO_STAFF_IDS.cashierByLocation.MNL
	)
}

function convenienceFee(channel: GatewayChannel, total: number): number {
	if (channel === "gcash") return 1500
	if (channel === "maya") return Math.round((total * 150) / 10000)
	if (channel === "linkbiz") return 2000
	return 1000 + Math.round((total * 250) / 10000)
}

function service(run: Run, code: string): ServiceInfo {
	const found = run.services.get(code)
	if (!found) throw new Error(`Service ${code} is missing; the reference module must run first`)
	return found
}

async function slotId(
	run: Run,
	serviceInfo: ServiceInfo,
	locationCode: string,
	startsAt: Date
): Promise<number> {
	const locationId = run.locationIds.get(locationCode)
	if (locationId === undefined) throw new Error(`Location ${locationCode} is missing`)
	const key = `${serviceInfo.id}:${locationId}:${startsAt.toISOString()}`
	const cached = run.slotIds.get(key)
	if (cached !== undefined) return cached

	const [inserted] = await run.tx
		.insert(scheduleSlots)
		.values({
			serviceId: serviceInfo.id,
			locationId,
			startsAt,
			endsAt: new Date(startsAt.getTime() + HOUR),
			capacity: Math.max(serviceInfo.capacity, 1),
		})
		.onConflictDoNothing()
		.returning({ id: scheduleSlots.id })
	let id = inserted?.id
	if (id === undefined) {
		const [existing] = await run.tx
			.select({ id: scheduleSlots.id })
			.from(scheduleSlots)
			.where(
				and(
					eq(scheduleSlots.serviceId, serviceInfo.id),
					eq(scheduleSlots.locationId, locationId),
					eq(scheduleSlots.startsAt, startsAt)
				)
			)
		id = existing?.id
	}
	if (id === undefined) throw new Error("Could not create a schedule slot")
	run.slotIds.set(key, id)
	return id
}

function documentPayload(
	run: Run,
	type: string,
	serviceInfo: ServiceInfo,
	client: PersonInfo,
	locationCode: string,
	issuedAt: Date
): { payload: Record<string, unknown>; validUntil: string | null } {
	const issued = manilaDayOf(issuedAt)
	const dateIssued = isoDate(issued)
	const station = run.locationNames.get(locationCode) ?? locationCode
	const oneYear = isoDate(addDays(issued, 364))
	switch (type) {
		case "icv-record": {
			const yellowFever = serviceInfo.code === "YV-FAX"
			const validUntil = yellowFever ? null : isoDate(addDays(issued, 3 * 365))
			return {
				validUntil,
				payload: {
					holder: {
						name: client.name,
						birthDate: client.birthDate,
						sex: client.gender,
						nationality: "Filipino",
						passportOrIdNumber: `P${client.id.replace(/\D/g, "").padStart(7, "0")}D`,
					},
					vaccine: yellowFever ? "Yellow Fever (17D), demo" : "Meningococcal ACWY, demo",
					dateGiven: dateIssued,
					batchNumber: `DEMO-${yellowFever ? "YF" : "MEN"}-${issued.year}`,
					vaccinatorName: "Demo Vaccinator",
					validFrom: dateIssued,
					validUntil,
					issuingStation: station,
				},
			}
		}
		case "pe-medical-certificate":
			return {
				validUntil: null,
				payload: {
					holder: { name: client.name },
					serviceName: serviceInfo.name,
					examinationDate: dateIssued,
					dateIssued,
					issuingLocation: station,
				},
			}
		case "sanitary-permit":
			return {
				validUntil: oneYear,
				payload: {
					holder: { name: `${client.name.split(" ")[0]}'s Demo Eatery` },
					establishmentType: "Restaurant",
					ownerName: client.name,
					address: `Demo Street, ${station}`,
					contactNumber: null,
					serviceName: serviceInfo.name,
					dateIssued,
					validFrom: dateIssued,
					validUntil: oneYear,
					issuingStation: station,
				},
			}
		case "food-safety-training":
			return {
				validUntil: null,
				payload: {
					holder: { name: client.name },
					employer: "Demo Foods Inc.",
					position: "Food handler",
					serviceName: serviceInfo.name,
					sessionDate: dateIssued,
					sessionStart: "09:00",
					sessionEnd: "12:00",
					venue: `${station} training room`,
					dateIssued,
					issuingStation: station,
				},
			}
		default:
			return {
				validUntil: null,
				payload: {
					holder: { name: client.name },
					issuingLocation: station,
					issuedAt: issuedAt.toISOString(),
					analysisOutcome: "pass",
					parameters: [
						{ name: "Total coliform", result: "<1.1 MPN/100 mL", outcome: "pass" },
						{ name: "pH", result: "7.2", outcome: "pass" },
					],
				},
			}
	}
}

async function writeDocument(
	run: Run,
	plan: BookingPlan,
	itemId: number,
	serviceInfo: ServiceInfo,
	issuedAt: Date
): Promise<void> {
	const type = serviceInfo.documentType
	if (!type || !DOCUMENT_PREFIXES[type]) return
	const client = run.people.get(plan.clientId)
	const locationId = run.locationIds.get(plan.locationCode)
	if (!client || locationId === undefined) return

	const sequenceKey = `${type}:${locationId}`
	const next = (run.documentNumbers.get(sequenceKey) ?? 0) + 1
	run.documentNumbers.set(sequenceKey, next)
	const year = manilaDayOf(issuedAt).year
	const documentNumber = `${DOCUMENT_PREFIXES[type]}-${plan.locationCode}-${year}-${String(next).padStart(6, "0")}`
	const verificationToken = token()
	const { payload, validUntil } = documentPayload(
		run,
		type,
		serviceInfo,
		client,
		plan.locationCode,
		issuedAt
	)

	const revoke =
		plan.revokeDocuments === true ||
		run.rng.chance(0.015) ||
		(run.revokeNextDocument && issuedAt.getTime() < run.now.getTime() - 20 * DAY)
	if (revoke) run.revokeNextDocument = false
	const revokedAt = new Date(issuedAt.getTime() + 2 * DAY)

	const [document] = await run.tx
		.insert(documents)
		.values({
			bookingItemId: itemId,
			documentType: type,
			documentNumber,
			verificationToken,
			issuingLocationId: locationId,
			issuedBy: officerFor(plan.locationCode),
			issuedAt,
			validUntil,
			status: revoke ? "revoked" : "valid",
			source: "qsps",
			payload,
			printCount: revoke ? 1 : run.rng.int(0, 2),
			statusReason: revoke ? "Issued with a wrong birth date (demo)" : null,
			statusChangedBy: revoke ? BASE_ADMIN_ID : null,
			createdAt: issuedAt,
			updatedAt: revoke ? revokedAt : issuedAt,
		})
		.returning({ id: documents.id })
	run.counts.documents += 1
	// Same target as DocumentsService (the document row id), so the
	// transaction monitor's timeline finds it (RON-294).
	const documentTarget = String(document?.id ?? documentNumber)
	run.audit.push({
		key: `document.issue:${documentNumber}`,
		domain: "certificates",
		action: "document.issue",
		actorId: officerFor(plan.locationCode),
		targetType: "document",
		targetId: documentTarget,
		newValue: { bookingItemId: itemId, documentType: type, documentNumber },
		createdAt: issuedAt,
	})

	if (revoke) {
		run.sampleTokens.revoked ??= verificationToken
		run.sampleTokens.revokedNumber ??= documentNumber
		run.audit.push({
			key: `document.revoke:${documentNumber}`,
			domain: "certificates",
			action: "document.revoke",
			actorId: BASE_ADMIN_ID,
			targetType: "document",
			targetId: documentTarget,
			oldValue: { status: "valid" },
			newValue: { status: "revoked" },
			reason: "Issued with a wrong birth date (demo)",
			createdAt: revokedAt,
		})
	} else if (validUntil === null || validUntil >= isoDate(run.today)) {
		run.sampleTokens.valid ??= verificationToken
		run.sampleTokens.validNumber ??= documentNumber
	}
}

function notification(
	run: Run,
	userId: string,
	channel: "email" | "sms",
	template: string,
	key: string,
	at: Date,
	payload: Record<string, unknown>
): typeof notifications.$inferInsert {
	run.counts.notifications += 1
	const failed = run.rng.chance(0.04)
	return {
		userId,
		channel,
		template,
		payload,
		status: failed ? "failed" : "sent",
		attempts: failed ? 5 : 1,
		dedupeKey: `seed:${key}:${channel}:${template}`,
		nextAttemptAt: at,
		createdAt: at,
	}
}

/** QSPS-YYMMDD-XXXXXX: the Manila day the booking was made and a suffix from its stable key. */
export function bookingReference(plan: Pick<BookingPlan, "key" | "createdAt">): string {
	return `QSPS-${yymmdd(manilaDayOf(plan.createdAt))}-${stableReferenceSuffix(plan.key)}`
}

/** Writes one planned booking with its items, payments, documents and audit (pushed to `run.audit`). */
export async function writeBooking(run: Run, plan: BookingPlan): Promise<number> {
	const { tx } = run
	const referenceNumber = bookingReference(plan)
	const itemServices = plan.items.map(item => service(run, item.serviceCode))
	const total = itemServices.reduce((sum, s) => sum + s.feeCentavos, 0)
	const expediteService = plan.expedite ? service(run, plan.expedite.serviceCode) : null
	const totalCentavos = total || (expediteService?.feeCentavos ?? 0)

	const [booking] = await tx
		.insert(bookings)
		.values({
			referenceNumber,
			clientId: plan.clientId,
			status: plan.status,
			kind: plan.kind,
			totalCentavos,
			holdExpiresAt: plan.holdExpiresAt ?? null,
			payOnsite: plan.payOnsite ?? false,
			cancelReason: plan.cancelReason ?? null,
			cancelledAt: plan.cancelledAt ?? null,
			vipJustification: plan.vipJustification ?? null,
			createdBy: plan.createdBy,
			createdAt: plan.createdAt,
			updatedAt: plan.cancelledAt ?? plan.createdAt,
		})
		.onConflictDoNothing()
		.returning({ id: bookings.id })
	if (!booking) {
		throw new Error(`Booking reference ${referenceNumber} already exists (key ${plan.key})`)
	}
	run.bookingIdByKey.set(plan.key, booking.id)
	run.counts.bookings += 1

	// Items, their slots, processing and documents.
	const itemIds: number[] = []
	for (const [index, item] of plan.items.entries()) {
		const serviceInfo = itemServices[index]
		if (!serviceInfo) continue
		const scheduleSlotId = await slotId(run, serviceInfo, plan.locationCode, item.startsAt)
		const locationId = run.locationIds.get(plan.locationCode) ?? 0
		const [row] = await tx
			.insert(bookingItems)
			.values({
				bookingId: booking.id,
				serviceId: serviceInfo.id,
				scheduleSlotId,
				locationId,
				feeCentavos: serviceInfo.feeCentavos,
				status: item.status,
				rescheduleCount: item.rescheduled ? 1 : 0,
				createdAt: plan.createdAt,
				updatedAt: item.rescheduled?.at ?? plan.createdAt,
			})
			.returning({ id: bookingItems.id })
		if (!row) continue
		itemIds.push(row.id)
		if (PLACE_HOLDING.includes(plan.status)) {
			run.slotIncrements.set(scheduleSlotId, (run.slotIncrements.get(scheduleSlotId) ?? 0) + 1)
		}

		// RON-294: a reschedule, audited like BookingsService (client or staff).
		if (item.rescheduled) {
			const moved = item.rescheduled
			const byStaff = moved.by === "staff"
			run.audit.push({
				key: `reschedule:${plan.key}:${index}`,
				domain: "bookings",
				action: byStaff ? "booking_item.staff_reschedule" : "booking_item.reschedule",
				actorId: byStaff ? (moved.staffId ?? officerFor(plan.locationCode)) : plan.clientId,
				targetType: "booking_item",
				targetId: String(row.id),
				oldValue: { bookingId: booking.id, startsAt: moved.fromStartsAt.toISOString() },
				newValue: { bookingId: booking.id, startsAt: item.startsAt.toISOString() },
				reason: byStaff ? "Demo: client asked at the counter" : null,
				createdAt: moved.at,
			})
		}

		if (PROCESSED_ITEM_STATUSES.includes(item.status)) {
			const officer = officerFor(plan.locationCode)
			// RON-294: the check-in, audited like BookingsService.checkIn.
			const checkedInAt = new Date(
				Math.min(item.startsAt.getTime() + 2 * MINUTE, run.now.getTime() - 2 * MINUTE)
			)
			run.audit.push({
				key: `check_in:${plan.key}:${index}`,
				domain: "bookings",
				action: "booking_item.check_in",
				actorId: officer,
				targetType: "booking_item",
				targetId: String(row.id),
				oldValue: { status: "booked" },
				newValue: { status: "checked_in" },
				createdAt: checkedInAt,
			})
			const assessedAt = new Date(
				Math.min(item.startsAt.getTime() + 40 * MINUTE, run.now.getTime() - MINUTE)
			)
			const outcomes: Array<"cleared" | "returned" | "rejected"> =
				item.status === "returned"
					? ["returned"]
					: item.status === "rejected"
						? ["rejected"]
						: ["issued", "cleared", "pending_head_approval"].includes(item.status)
							? ["cleared"]
							: []
			for (const outcome of outcomes) {
				await tx.insert(assessments).values({
					bookingItemId: row.id,
					staffId: officer,
					outcome,
					notes: outcome === "cleared" ? null : "Demo: details do not match the passport",
					corrections: {},
					createdAt: assessedAt,
				})
				run.audit.push({
					key: `assessment:${plan.key}:${index}`,
					domain: "processing",
					action: "assessment.create",
					actorId: officer,
					targetType: "booking_item",
					targetId: String(row.id),
					newValue: { outcome },
					createdAt: assessedAt,
				})
			}
			if (item.status === "issued") {
				await writeDocument(run, plan, row.id, serviceInfo, assessedAt)
			}
		}
	}

	// Expedite request (BKG-6).
	if (plan.expedite && expediteService) {
		const locationId = run.locationIds.get(plan.locationCode) ?? 0
		const decided = plan.expedite.decision !== "pending"
		await tx.insert(expediteRequests).values({
			bookingId: booking.id,
			serviceId: expediteService.id,
			locationId,
			requestedDate: isoDate(plan.expedite.requestedDate),
			reason: plan.expedite.reason,
			decidedBy: decided ? BASE_ADMIN_ID : null,
			decidedAt: decided ? (plan.expedite.decidedAt ?? plan.createdAt) : null,
			rejectionReason:
				plan.expedite.decision === "rejected"
					? "Demo: no vaccinator available on the requested date"
					: null,
			createdAt: plan.createdAt,
			updatedAt: plan.expedite.decidedAt ?? plan.createdAt,
		})
		if (decided) {
			run.audit.push({
				key: `expedite:${plan.key}`,
				domain: "bookings",
				action:
					plan.expedite.decision === "approved"
						? "booking.expedite.approve"
						: "booking.expedite.reject",
				actorId: BASE_ADMIN_ID,
				targetType: "booking",
				targetId: String(booking.id),
				newValue: { decision: plan.expedite.decision },
				createdAt: plan.expedite.decidedAt ?? plan.createdAt,
			})
		}
	}

	// Policy acceptances (ADM-9), for bookings a client made.
	if (plan.createdBy === plan.clientId) {
		const bookedOn = isoDate(manilaDayOf(plan.createdAt))
		const accepted = new Map<string, number>()
		for (const document of run.acceptanceDocs) {
			if (document.withdrawn || document.effectiveFrom > bookedOn) continue
			accepted.set(String(document.id), document.id)
		}
		for (const policyDocumentId of accepted.values()) {
			await tx
				.insert(policyAcceptances)
				.values({
					bookingId: booking.id,
					policyDocumentId,
					clientId: plan.clientId,
					acceptedAt: plan.createdAt,
				})
				.onConflictDoNothing()
		}
	}

	// Payments, receipts, gateway events.
	const notificationRows: Array<typeof notifications.$inferInsert> = []
	let firstSucceededPaymentId: number | null = null
	for (const [index, payment] of plan.payments.entries()) {
		const fee =
			payment.kind === "gateway" ? convenienceFee(payment.channel ?? "gcash", totalCentavos) : 0
		const rebookedBookingId = payment.review?.rebookedBookingKey
			? (run.bookingIdByKey.get(payment.review.rebookedBookingKey) ?? null)
			: null
		const review = payment.review
			? {
					reviewResolution: payment.review.resolution,
					reviewNote: payment.review.note,
					rebookedBookingId,
					reviewedBy: BASE_ADMIN_ID,
					reviewedAt: payment.review.at,
				}
			: {}
		const row =
			payment.kind === "onsite"
				? buildSeedPayment({
						kind: "onsite",
						bookingId: booking.id,
						amountCentavos: totalCentavos,
						status: payment.status,
						createdAt: payment.at,
						collectedBy: payment.collectedBy ?? cashierFor(plan.locationCode),
						tenderType: payment.tender ?? "cash",
						referenceKey: `${referenceNumber}-${index + 1}`,
						needsReview: payment.needsReview,
						...review,
					})
				: buildSeedPayment({
						kind: "gateway",
						bookingId: booking.id,
						amountCentavos: totalCentavos + fee,
						convenienceFeeCentavos: fee,
						channelCode: payment.channel ?? "gcash",
						providerCode: DEMO_CHANNEL_PROVIDERS[payment.channel ?? "gcash"],
						referenceKey: seedTransactionNumber(
							payment.channel ?? "gcash",
							yymmdd(manilaDayOf(payment.at)),
							`${referenceNumber}-${index + 1}`
						),
						status: payment.status,
						createdAt: payment.at,
						needsReview: payment.needsReview,
						...review,
					})
		const [written] = await tx.insert(payments).values(row).returning({ id: payments.id })
		if (!written) continue

		const paid = payment.status === "succeeded" || payment.status === "refunded"
		const issuedAt = paid ? payment.at : null
		run.writtenPayments.push({
			id: written.id,
			status: payment.status,
			kind: payment.kind,
			collectedBy: row.collectedBy ?? null,
			tender: payment.tender ?? (payment.kind === "onsite" ? "cash" : null),
			amount: row.amountCentavos,
			issuedAt,
			locationCode: plan.locationCode,
		})
		if (paid && firstSucceededPaymentId === null) firstSucceededPaymentId = written.id

		if (paid) {
			const client = run.people.get(plan.clientId)
			await tx.insert(receipts).values({
				paymentId: written.id,
				receiptNumber: `QSPS-R-${yymmdd(manilaDayOf(payment.at))}-${String(written.id).padStart(6, "0")}`,
				verificationToken: token(),
				clientName: client?.name ?? "Demo Client",
				channelName:
					payment.kind === "onsite"
						? TENDER_NAMES[payment.tender ?? "cash"]
						: GATEWAY_CHANNEL_NAMES[payment.channel ?? "gcash"],
				serviceLines: itemServices.map(s => ({ serviceName: s.name, feeCentavos: s.feeCentavos })),
				issuedAt: payment.at,
			})
			notificationRows.push(
				notification(
					run,
					plan.clientId,
					"email",
					payment.needsReview ? "payment_received_review" : "payment_received",
					`${plan.key}:${index}`,
					payment.at,
					{ referenceNumber }
				)
			)
		}

		if (payment.kind === "gateway" && payment.status !== "initiated") {
			await tx.insert(paymentEvents).values({
				paymentId: written.id,
				providerCode: row.providerCode,
				providerEventId: `seed-${referenceNumber}-${index + 1}`,
				payload: {
					type: `payment.${paid ? "succeeded" : payment.status}`,
					reference: referenceNumber,
				},
				signatureValid: true,
				processedAt: payment.at,
				createdAt: payment.at,
			})
		}

		run.audit.push(
			payment.kind === "onsite"
				? {
						key: `payment:${plan.key}:${index}`,
						domain: "payments",
						action: "payment.collect_onsite",
						actorId: row.collectedBy ?? null,
						targetType: "payment",
						targetId: String(written.id),
						newValue: { status: payment.status, amountCentavos: row.amountCentavos },
						createdAt: payment.at,
					}
				: payment.status === "initiated" || payment.status === "pending"
					? {
							// RON-294: a checkout the client started that never completed.
							key: `payment:${plan.key}:${index}`,
							domain: "payments",
							action: "payment.checkout",
							actorId: plan.clientId,
							targetType: "payment",
							targetId: String(written.id),
							newValue: { status: payment.status, channel: payment.channel },
							createdAt: payment.at,
						}
					: {
							key: `payment:${plan.key}:${index}`,
							domain: "payments",
							action: paid ? "payment.succeeded" : `payment.${payment.status}`,
							actorId: null,
							targetType: "payment",
							targetId: String(written.id),
							newValue: { status: payment.status, channel: payment.channel },
							createdAt: payment.at,
						}
		)
	}

	// Refund or forfeiture request (PAY-7).
	if (plan.refund) {
		const refund = plan.refund
		const decided = refund.status !== "requested"
		const decider = DEMO_STAFF_IDS.admin2
		await tx.insert(refundRequests).values({
			bookingId: booking.id,
			paymentId: refund.onPayment ? firstSucceededPaymentId : null,
			kind: refund.kind,
			status: refund.status,
			reason: refund.reason,
			requestedBy: DEMO_STAFF_IDS.sysadmin,
			decidedBy: decided ? decider : null,
			decidedAt: decided ? new Date(refund.at.getTime() + DAY) : null,
			decisionNote: refund.status === "rejected" ? "Demo: outside the refund window" : null,
			settlementReference:
				refund.status === "settled" ? `DEMO-REF-${stableReferenceSuffix(plan.key)}` : null,
			settledBy: refund.status === "settled" ? decider : null,
			settledAt: refund.status === "settled" ? new Date(refund.at.getTime() + 3 * DAY) : null,
			createdAt: refund.at,
			updatedAt: refund.at,
		})
		run.audit.push({
			key: `refund.request:${plan.key}`,
			domain: "payments",
			action: "refund.request",
			actorId: DEMO_STAFF_IDS.sysadmin,
			targetType: "booking",
			targetId: String(booking.id),
			newValue: { kind: refund.kind },
			reason: refund.reason,
			createdAt: refund.at,
		})
		if (decided) {
			run.audit.push({
				key: `refund.decide:${plan.key}`,
				domain: "payments",
				action: refund.status === "rejected" ? "refund.reject" : "refund.approve",
				actorId: decider,
				targetType: "booking",
				targetId: String(booking.id),
				newValue: { status: refund.status === "rejected" ? "rejected" : "approved" },
				createdAt: new Date(refund.at.getTime() + DAY),
			})
		}
		if (refund.status === "settled") {
			run.audit.push({
				key: `refund.settle:${plan.key}`,
				domain: "payments",
				action: "refund.settle",
				actorId: decider,
				targetType: "booking",
				targetId: String(booking.id),
				newValue: { status: "settled", kind: refund.kind },
				createdAt: new Date(Math.min(refund.at.getTime() + 3 * DAY, run.now.getTime() - MINUTE)),
			})
		}
	}

	// Booking notifications and audit.
	const client = run.people.get(plan.clientId)
	if (plan.status !== "pending_approval" && plan.status !== "rejected") {
		notificationRows.push(
			notification(run, plan.clientId, "email", "booking_confirmed", plan.key, plan.createdAt, {
				referenceNumber,
			})
		)
		if (client && run.rng.chance(0.3)) {
			notificationRows.push(
				notification(run, plan.clientId, "sms", "booking_confirmed", plan.key, plan.createdAt, {
					referenceNumber,
				})
			)
		}
	}
	if (notificationRows.length > 0) {
		await tx.insert(notifications).values(notificationRows).onConflictDoNothing()
	}

	run.audit.push({
		key: `booking.create:${plan.key}`,
		domain: "bookings",
		action:
			plan.kind === "walk-in"
				? "booking.walk_in.create"
				: plan.kind === "vip"
					? "booking.vip.create"
					: "booking.create",
		actorId: plan.createdBy,
		targetType: "booking",
		targetId: String(booking.id),
		newValue: { kind: plan.kind, totalCentavos },
		createdAt: plan.createdAt,
	})
	if (plan.status === "cancelled" && plan.cancelledAt) {
		run.audit.push({
			key: `booking.cancelled:${plan.key}`,
			domain: "bookings",
			action: "booking.cancelled",
			actorId: plan.cancelReason === "client_cancelled" ? plan.clientId : null,
			targetType: "booking",
			targetId: String(booking.id),
			oldValue: { status: "pending_payment" },
			newValue: { status: "cancelled", cancelReason: plan.cancelReason },
			createdAt: plan.cancelledAt,
		})
	}

	return booking.id
}

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

const SERVICE_WEIGHTS: ReadonlyArray<readonly [string, number]> = [
	["YV-FAX", 35],
	["PHYSICAL-EXAM", 25],
	["MENINGO-VAX", 15],
	["SANITARY-PERMIT", 10],
	["FOOD-SAFETY-SEMINAR", 10],
	["WATER-TESTING", 5],
]

type HistoryOutcome =
	| "completed"
	| "hold_expired"
	| "client_cancelled"
	| "no_show"
	| "forfeited"
	| "refunded"
	| "refund_rejected"
	| "expedite_rejected"

function historyPlan(
	run: Run,
	key: string,
	day: ManilaDay,
	locationCode: string,
	clients: readonly PersonInfo[]
): BookingPlan {
	const { rng } = run
	const firstService = rng.weighted(SERVICE_WEIGHTS)
	const serviceCodes = [firstService]
	if (rng.chance(0.15)) {
		const second = rng.weighted(SERVICE_WEIGHTS)
		if (second !== firstService) serviceCodes.push(second)
	}
	const hour = rng.pick(SLOT_HOURS)
	const startsAt = manilaTime(day, hour)
	const kind: BookingKind = rng.weighted([
		["regular", 85],
		["walk-in", 10],
		["vip", 3],
		["expedite", 2],
	] as const)
	const outcome: HistoryOutcome = rng.weighted([
		["completed", 72],
		["hold_expired", 7],
		["client_cancelled", 4],
		["no_show", 4],
		["forfeited", 3],
		["refunded", 4],
		["refund_rejected", 2],
		["expedite_rejected", 2],
	] as const)
	const client = rng.pick(clients)
	const walkIn = kind === "walk-in"
	const createdAt = walkIn
		? new Date(startsAt.getTime() - HOUR)
		: manilaTime(addDays(day, -rng.int(1, 14)), rng.int(7, 21), rng.int(0, 59))
	const createdBy =
		kind === "walk-in"
			? locationCode === "DVO" || locationCode === "CRK"
				? cashierFor(locationCode)
				: officerFor(locationCode)
			: kind === "vip"
				? BASE_ADMIN_ID
				: client.id

	// Recent Manila onsite payments are mostly taken by the collecting officer (PAY-10 data).
	const recentManila = locationCode === "MNL" && run.now.getTime() - startsAt.getTime() < 21 * DAY
	const onsite = walkIn || kind === "vip" || rng.chance(recentManila ? 0.8 : 0.5)
	const channel = rng.weighted([
		["gcash", 50],
		["maya", 30],
		["card", 20],
	] as const)
	const tender = rng.weighted([
		["cash", 70],
		["card", 20],
		["check", 10],
	] as const)
	const collectedBy =
		recentManila && rng.chance(0.8) ? DEMO_STAFF_IDS.collectingMnl : cashierFor(locationCode)
	const paidAt = onsite
		? new Date(startsAt.getTime() - rng.int(5, 30) * MINUTE)
		: new Date(createdAt.getTime() + rng.int(2, 40) * MINUTE)
	const paidPayment: PaymentPlan = onsite
		? { kind: "onsite", status: "succeeded", at: paidAt, tender, collectedBy }
		: { kind: "gateway", channel, status: "succeeded", at: paidAt }

	const base: BookingPlan = {
		key,
		createdAt,
		clientId: client.id,
		createdBy,
		kind: outcome === "expedite_rejected" ? "expedite" : kind,
		status: "completed",
		locationCode,
		items: serviceCodes.map(serviceCode => ({ serviceCode, startsAt, status: "issued" })),
		payOnsite: onsite,
		payments: [paidPayment],
		vipJustification:
			kind === "vip" ? "Demo: official delegation, approved by the station head" : undefined,
	}
	if (base.kind === "expedite" && outcome !== "expedite_rejected") {
		base.expedite = {
			serviceCode: firstService,
			requestedDate: day,
			reason: "Demo: flight on the requested date",
			decision: "approved",
			decidedAt: new Date(createdAt.getTime() + 3 * HOUR),
		}
	}

	switch (outcome) {
		case "completed":
			return base
		case "refund_rejected":
			return {
				...base,
				refund: {
					kind: "refund",
					status: "rejected",
					at: new Date(startsAt.getTime() + 2 * DAY),
					reason: "Demo: client asked for a refund after the service",
					onPayment: true,
				},
			}
		case "hold_expired": {
			const failedAttempt: PaymentPlan[] = rng.chance(0.5)
				? [
						{
							kind: "gateway",
							channel,
							status: rng.chance(0.5) ? "failed" : "expired",
							at: new Date(createdAt.getTime() + 5 * MINUTE),
						},
					]
				: []
			return {
				...base,
				kind: kind === "walk-in" || kind === "vip" ? "regular" : base.kind,
				createdBy: client.id,
				status: "cancelled",
				payOnsite: false,
				cancelReason: "hold_expired",
				cancelledAt: new Date(createdAt.getTime() + HOUR),
				items: base.items.map(item => ({ ...item, status: "booked" })),
				payments: failedAttempt,
			}
		}
		case "client_cancelled":
			return {
				...base,
				kind: kind === "walk-in" || kind === "vip" ? "regular" : base.kind,
				createdBy: client.id,
				status: "cancelled",
				payOnsite: true,
				cancelReason: "client_cancelled",
				cancelledAt: new Date(createdAt.getTime() + rng.int(2, 30) * HOUR),
				items: base.items.map(item => ({ ...item, status: "booked" })),
				payments: [],
			}
		case "no_show":
			return {
				...base,
				kind: "regular",
				createdBy: client.id,
				status: "cancelled",
				payOnsite: true,
				cancelReason: "no_show",
				cancelledAt: new Date(startsAt.getTime() + 2 * HOUR),
				items: base.items.map(item => ({ ...item, status: "no_show" })),
				payments: [],
			}
		case "forfeited":
			return {
				...base,
				kind: "regular",
				createdBy: client.id,
				status: "forfeited",
				payOnsite: false,
				items: base.items.map(item => ({ ...item, status: "no_show" })),
				payments: [{ kind: "gateway", channel, status: "succeeded", at: paidAt }],
				refund: {
					kind: "forfeiture",
					status: rng.chance(0.5) ? "settled" : "approved",
					at: new Date(startsAt.getTime() + DAY),
					reason: "Demo: client did not arrive (no-show)",
				},
			}
		case "refunded":
			return {
				...base,
				status: "refunded",
				items: base.items.map(item => ({ ...item, status: "booked" })),
				payments: [{ ...paidPayment, status: "refunded" }],
				refund: {
					kind: "refund",
					status: "settled",
					at: new Date(startsAt.getTime() - 3 * DAY),
					reason: "Demo: client's travel was cancelled",
				},
			}
		case "expedite_rejected":
			return {
				...base,
				kind: "expedite",
				createdBy: client.id,
				status: "rejected",
				items: [],
				payments: [],
				payOnsite: false,
				expedite: {
					serviceCode: firstService,
					requestedDate: day,
					reason: "Demo: urgent travel",
					decision: "rejected",
					decidedAt: new Date(createdAt.getTime() + 4 * HOUR),
				},
			}
	}
}

/** Today's and upcoming work: the queues a demo opens first. */
function currentPlans(run: Run, clients: readonly PersonInfo[]): BookingPlan[] {
	const { now, today, rng } = run
	const plans: BookingPlan[] = []
	const verified = "demo-client-verified"
	const startOfToday = manilaTime(today, 0)
	const recent = (minutesAgo: number) =>
		new Date(Math.max(now.getTime() - minutesAgo * MINUTE, startOfToday.getTime() + MINUTE))
	/** Unclamped: for anything that need not fall on today. */
	const ago = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * MINUTE)
	const clientAt = (index: number) => clients[index % clients.length]?.id ?? verified

	// Cashier lookup (RON-283 AC2): unpaid "pay at the cashier" bookings today.
	const pendingToday: Array<[string, string, number]> = [
		[verified, "MNL", 16],
		[clientAt(0), "MNL", 17],
		[clientAt(1), "MNL", 18],
		[clientAt(2), "MNL", 19],
		[clientAt(3), "CEB", 15],
	]
	for (const [index, [clientId, locationCode, hour]] of pendingToday.entries()) {
		plans.push({
			key: `current:pending-today:${index}`,
			createdAt: recent(120 - index * 7),
			clientId,
			createdBy: clientId,
			kind: "regular",
			status: "pending_payment",
			locationCode,
			payOnsite: true,
			items: [
				{
					serviceCode: index % 2 === 0 ? "YV-FAX" : "PHYSICAL-EXAM",
					startsAt: manilaTime(today, hour),
					status: "booked",
				},
			],
			payments: [],
		})
	}

	// Processing queue today: one paid booking per item status.
	const todayStatuses: ItemStatus[] = [
		"booked",
		"checked_in",
		"in_assessment",
		"returned",
		"pending_head_approval",
		"cleared",
		"issued",
	]
	for (const [index, status] of todayStatuses.entries()) {
		const onsite = index === 1
		plans.push({
			key: `current:processing-today:${status}`,
			createdAt: recent(200 - index * 10),
			clientId: clientAt(4 + index),
			createdBy: clientAt(4 + index),
			kind: "regular",
			status: status === "issued" ? "completed" : "paid",
			locationCode: "MNL",
			payOnsite: onsite,
			items: [
				{
					serviceCode: index % 3 === 0 ? "PHYSICAL-EXAM" : "YV-FAX",
					startsAt: manilaTime(today, SLOT_HOURS[index % 3] ?? 8),
					status,
				},
			],
			payments: [
				onsite
					? {
							kind: "onsite",
							status: "succeeded",
							at: recent(30),
							tender: "cash",
							collectedBy: DEMO_STAFF_IDS.collectingMnl,
						}
					: {
							kind: "gateway",
							channel: "gcash",
							status: "succeeded",
							at: recent(150 - index * 10),
						},
			],
		})
	}
	plans.push({
		key: "current:processing-today:ceb",
		createdAt: recent(90),
		clientId: clientAt(11),
		createdBy: clientAt(11),
		kind: "regular",
		status: "paid",
		locationCode: "CEB",
		items: [{ serviceCode: "YV-FAX", startsAt: manilaTime(today, 9), status: "checked_in" }],
		payments: [{ kind: "gateway", channel: "maya", status: "succeeded", at: recent(80) }],
	})

	// The full slot: Manila, Yellow Fever, next weekday 09:00 (capacity set to 2 below).
	const special = specialSlotDay(today)
	for (const index of [0, 1]) {
		plans.push({
			key: `current:full-slot:${index}`,
			createdAt: ago(300 + index * 20),
			clientId: clientAt(12 + index),
			createdBy: clientAt(12 + index),
			kind: "regular",
			status: "paid",
			locationCode: "MNL",
			items: [{ serviceCode: "YV-FAX", startsAt: manilaTime(special, 9), status: "booked" }],
			payments: [
				{ kind: "gateway", channel: "card", status: "succeeded", at: ago(290 + index * 20) },
			],
		})
	}

	// Upcoming bookings over the next weeks.
	let day = addDays(today, 1)
	for (let index = 0; index < 24; index += 1) {
		do day = addDays(day, 1)
		while (weekday(day) === 0 || weekday(day) === 6)
		const locationCode = DEMO_LOCATION_CODES[index % DEMO_LOCATION_CODES.length] ?? "MNL"
		const clientId = index < 3 ? verified : clientAt(index + 3)
		const roll = rng.next()
		const startsAt = manilaTime(day, rng.pick([8, 10, 14, 15] as const))
		const serviceCode = rng.weighted(SERVICE_WEIGHTS)
		const createdAt = ago(rng.int(60, 3 * 24 * 60))
		if (roll < 0.6) {
			plans.push({
				key: `current:upcoming:${index}`,
				createdAt,
				clientId,
				createdBy: clientId,
				kind: "regular",
				status: "paid",
				locationCode,
				items: [{ serviceCode, startsAt, status: "booked" }],
				payments: [
					{
						kind: "gateway",
						channel: rng.pick(["gcash", "maya", "card"] as const),
						status: "succeeded",
						at: new Date(createdAt.getTime() + 5 * MINUTE),
					},
				],
			})
		} else {
			plans.push({
				key: `current:upcoming:${index}`,
				createdAt,
				clientId,
				createdBy: clientId,
				kind: "regular",
				status: "pending_payment",
				locationCode,
				payOnsite: true,
				items: [{ serviceCode, startsAt, status: "booked" }],
				payments: [],
			})
		}
	}

	// Two online bookings still within their payment hold.
	for (const index of [0, 1]) {
		const clientId = clientAt(15 + index)
		plans.push({
			key: `current:on-hold:${index}`,
			createdAt: new Date(now.getTime() - 10 * MINUTE),
			clientId,
			createdBy: clientId,
			kind: "regular",
			status: "pending_payment",
			locationCode: "MNL",
			holdExpiresAt: new Date(now.getTime() + 50 * MINUTE),
			items: [
				{
					serviceCode: "MENINGO-VAX",
					startsAt: manilaTime(addDays(special, 2 + index), 10),
					status: "booked",
				},
			],
			payments: [],
		})
	}

	// A future VIP booking.
	plans.push({
		key: "current:vip",
		createdAt: ago(400),
		clientId: clientAt(17),
		createdBy: BASE_ADMIN_ID,
		kind: "vip",
		status: "paid",
		locationCode: "MNL",
		payOnsite: true,
		vipJustification: "Demo: visiting delegation, approved by the station head",
		items: [
			{ serviceCode: "YV-FAX", startsAt: manilaTime(addDays(special, 1), 8), status: "booked" },
		],
		payments: [
			{
				kind: "onsite",
				status: "succeeded",
				at: ago(390),
				tender: "cash",
				collectedBy: DEMO_STAFF_IDS.cashierByLocation.MNL,
			},
		],
	})

	// Expedite queue (BKG-6): pending, approved, rejected.
	for (const index of [0, 1, 2]) {
		const clientId = clientAt(18 + index)
		plans.push({
			key: `current:expedite-pending:${index}`,
			createdAt: ago(60 * (index + 2)),
			clientId,
			createdBy: clientId,
			kind: "expedite",
			status: "pending_approval",
			locationCode: index === 2 ? "CEB" : "MNL",
			items: [],
			payments: [],
			expedite: {
				serviceCode: "YV-FAX",
				requestedDate: addDays(today, 2 + index),
				reason: `Demo: flight to Lagos on ${isoDate(addDays(today, 4 + index))}`,
				decision: "pending",
			},
		})
	}
	plans.push({
		key: "current:expedite-approved",
		createdAt: ago(26 * 60),
		clientId: clientAt(21),
		createdBy: clientAt(21),
		kind: "expedite",
		status: "pending_payment",
		locationCode: "MNL",
		payOnsite: true,
		items: [
			{ serviceCode: "YV-FAX", startsAt: manilaTime(addDays(special, 1), 15), status: "booked" },
		],
		payments: [],
		expedite: {
			serviceCode: "YV-FAX",
			requestedDate: addDays(special, 1),
			reason: "Demo: flight to Nairobi",
			decision: "approved",
			decidedAt: ago(20 * 60),
		},
	})
	plans.push({
		key: "current:expedite-rejected",
		createdAt: ago(50 * 60),
		clientId: clientAt(22),
		createdBy: clientAt(22),
		kind: "expedite",
		status: "rejected",
		locationCode: "MNL",
		items: [],
		payments: [],
		expedite: {
			serviceCode: "YV-FAX",
			requestedDate: addDays(today, 1),
			reason: "Demo: flight tomorrow",
			decision: "rejected",
			decidedAt: ago(40 * 60),
		},
	})

	// Refund queue (PAY-7) in every state.
	const refundFuture = addDays(special, 5)
	const refundCases: Array<[string, RefundPlan["status"], RefundPlan["kind"], BookingStatus]> = [
		["requested", "requested", "refund", "refund_requested"],
		["approved", "approved", "refund", "refund_requested"],
		["settled", "settled", "refund", "refunded"],
		["rejected", "rejected", "refund", "paid"],
		["forfeiture-requested", "requested", "forfeiture", "refund_requested"],
	]
	for (const [index, [name, status, kind, bookingStatus]] of refundCases.entries()) {
		const createdAt = ago(5 * 24 * 60 + index * 60)
		const clientId = index === 0 ? verified : clientAt(index)
		plans.push({
			key: `current:refund:${name}`,
			createdAt,
			clientId,
			createdBy: clientId,
			kind: "regular",
			status: bookingStatus,
			locationCode: "MNL",
			items: [
				{
					serviceCode: "YV-FAX",
					startsAt: manilaTime(refundFuture, 10 + (index % 2) * 3),
					status: "booked",
				},
			],
			payments: [
				{
					kind: "gateway",
					channel: "gcash",
					status: status === "settled" ? "refunded" : "succeeded",
					at: new Date(createdAt.getTime() + 10 * MINUTE),
				},
			],
			refund: {
				kind,
				status,
				at: ago(2 * 24 * 60 + index * 30),
				reason:
					kind === "forfeiture" ? "Demo: no-show, fee forfeited" : "Demo: travel plans changed",
				onPayment: true,
			},
		})
	}

	// Payment exceptions (PAY-6): money arrived after the hold expired.
	const lateCase = (name: string, review?: PaymentPlan["review"]): BookingPlan => {
		const createdAt = ago(3 * 24 * 60 + plans.length)
		const clientId = clientAt(plans.length)
		return {
			key: `current:exception:${name}`,
			createdAt,
			clientId,
			createdBy: clientId,
			kind: "regular",
			status: "cancelled",
			cancelReason: "hold_expired",
			cancelledAt: new Date(createdAt.getTime() + HOUR),
			locationCode: "MNL",
			items: [
				{
					serviceCode: "PHYSICAL-EXAM",
					startsAt: manilaTime(addDays(special, 3), 13),
					status: "booked",
				},
			],
			payments: [
				{
					kind: "gateway",
					channel: "maya",
					status: "succeeded",
					needsReview: true,
					at: new Date(createdAt.getTime() + 75 * MINUTE),
					review,
				},
			],
		}
	}
	plans.push(lateCase("open-1"))
	plans.push(lateCase("open-2"))
	plans.push({
		key: "current:exception:rebooked-target",
		createdAt: ago(2 * 24 * 60),
		clientId: clientAt(30),
		createdBy: BASE_ADMIN_ID,
		kind: "regular",
		status: "paid",
		locationCode: "MNL",
		items: [
			{
				serviceCode: "PHYSICAL-EXAM",
				startsAt: manilaTime(addDays(special, 4), 9),
				status: "booked",
			},
		],
		payments: [],
	})
	plans.push(
		lateCase("rebooked", {
			resolution: "rebooked",
			note: "Demo: moved to a new booking for the same service",
			at: ago(2 * 24 * 60),
			rebookedBookingKey: "current:exception:rebooked-target",
		})
	)
	const refundException = lateCase("refund-requested", {
		resolution: "refund_requested",
		note: "Demo: client asked for the money back",
		at: ago(2 * 24 * 60),
	})
	refundException.refund = {
		kind: "refund",
		status: "requested",
		at: ago(2 * 24 * 60),
		reason: "Demo: late payment, client asked for a refund",
		onPayment: true,
	}
	plans.push(refundException)

	return plans
}

// ---------------------------------------------------------------------------
// After the bookings
// ---------------------------------------------------------------------------

/** Adds the place-holding bookings written in this run to their slots' counts. */
export async function applySlotIncrements(run: Run): Promise<void> {
	for (const [id, increment] of run.slotIncrements) {
		await run.tx
			.update(scheduleSlots)
			.set({ bookedCount: sql`${scheduleSlots.bookedCount} + ${increment}` })
			.where(eq(scheduleSlots.id, id))
	}
	run.slotIncrements.clear()
}

async function applySlotCounts(run: Run): Promise<void> {
	await applySlotIncrements(run)
	// The demo's full slot: capacity equals its two bookings.
	const yellowFever = run.services.get("YV-FAX")
	const manila = run.locationIds.get("MNL")
	if (yellowFever && manila !== undefined) {
		await run.tx
			.update(scheduleSlots)
			.set({ capacity: 2, bookedCount: 2 })
			.where(
				and(
					eq(scheduleSlots.serviceId, yellowFever.id),
					eq(scheduleSlots.locationId, manila),
					eq(scheduleSlots.startsAt, manilaTime(specialSlotDay(run.today), 9))
				)
			)
	}
}

export async function applyDocumentSequences(run: Run): Promise<void> {
	for (const [key, last] of run.documentNumbers) {
		const [documentType, locationId] = key.split(":")
		if (!documentType || !locationId) continue
		await run.tx
			.insert(documentSequences)
			.values({ documentType, locationId: Number(locationId), nextNumber: last + 1 })
			.onConflictDoUpdate({
				target: [documentSequences.documentType, documentSequences.locationId],
				set: { nextNumber: sql`greatest(${documentSequences.nextNumber}, ${last + 1})` },
			})
	}
}

/**
 * PAY-10: the Manila collecting officer's onsite collections. Days older than
 * a week are closed and verified with a deposit; 3-6 days old are closed;
 * the last two days stay open so "Close day" has something to do.
 */
async function writeCollectionReports(run: Run): Promise<number> {
	const collector = DEMO_STAFF_IDS.collectingMnl
	const manila = run.locationIds.get("MNL")
	if (manila === undefined) return 0
	const byDay = new Map<string, WrittenPayment[]>()
	for (const payment of run.writtenPayments) {
		if (payment.collectedBy !== collector || payment.issuedAt === null) continue
		if (payment.status !== "succeeded") continue
		const day = isoDate(manilaDayOf(payment.issuedAt))
		byDay.set(day, [...(byDay.get(day) ?? []), payment])
	}

	let written = 0
	for (const [day, dayPayments] of byDay) {
		const age = (run.now.getTime() - new Date(`${day}T00:00:00+08:00`).getTime()) / DAY
		if (age < 3) continue
		const sum = (tender: Tender) =>
			dayPayments.filter(p => p.tender === tender).reduce((total, p) => total + p.amount, 0)
		const verified = age >= 7
		const [dayOf] = [manilaDayOf(new Date(`${day}T12:00:00+08:00`))]
		if (!dayOf) continue
		const closedAt = manilaTime(dayOf, 17, 30)
		const [report] = await run.tx
			.insert(collectionReports)
			.values({
				collectorId: collector,
				locationId: manila,
				businessDate: day,
				status: verified ? "verified" : "closed",
				receiptCount: dayPayments.length,
				cashCentavos: sum("cash"),
				cardCentavos: sum("card"),
				checkCentavos: sum("check"),
				totalCentavos: dayPayments.reduce((total, p) => total + p.amount, 0),
				closedAt,
				verifiedBy: verified ? BASE_ADMIN_ID : null,
				verifiedAt: verified ? new Date(closedAt.getTime() + 2 * DAY) : null,
				createdAt: closedAt,
				updatedAt: closedAt,
			})
			.returning({ id: collectionReports.id })
		if (!report) continue
		written += 1
		await run.tx
			.update(payments)
			.set({ collectionReportId: report.id })
			.where(
				inArray(
					payments.id,
					dayPayments.map(p => p.id)
				)
			)
		run.audit.push({
			key: `collection_report.close:${day}`,
			domain: "payments",
			action: "collection_report.close",
			actorId: collector,
			targetType: "collection_report",
			targetId: String(report.id),
			newValue: { businessDate: day, receiptCount: dayPayments.length },
			createdAt: closedAt,
		})
		if (verified) {
			await run.tx.insert(deposits).values({
				collectionReportId: report.id,
				bank: "Demo Bank",
				depositedOn: isoDate(addDays(dayOf, 1)),
				reference: `DEMO-DEP-${day.replaceAll("-", "")}`,
				amountCentavos: dayPayments.reduce((total, p) => total + p.amount, 0),
				// No file behind this key: the slip image is not part of the demo data.
				slipKey: `deposit-slips/${collector}/5eed0000-0000-4000-8000-${day.replaceAll("-", "").padStart(12, "0")}.png`,
				recordedBy: collector,
				createdAt: new Date(closedAt.getTime() + DAY),
			})
		}
	}
	return written
}

/** Closed cashier sessions on the days each cashier took money in the last two weeks. */
async function writeCashierSessions(run: Run): Promise<void> {
	const days = new Map<string, Set<string>>()
	for (const payment of run.writtenPayments) {
		if (payment.kind !== "onsite" || !payment.collectedBy || !payment.issuedAt) continue
		if (run.now.getTime() - payment.issuedAt.getTime() > 14 * DAY) continue
		const day = isoDate(manilaDayOf(payment.issuedAt))
		if (day === isoDate(run.today)) continue
		days.set(payment.collectedBy, (days.get(payment.collectedBy) ?? new Set()).add(day))
	}
	for (const [cashierId, cashierDays] of days) {
		for (const day of cashierDays) {
			const dayOf = manilaDayOf(new Date(`${day}T12:00:00+08:00`))
			await run.tx.insert(cashierSessions).values({
				cashierId,
				openedAt: manilaTime(dayOf, 7, 45),
				closedAt: manilaTime(dayOf, 17, 15),
			})
		}
	}
}

/** ADM-10: pending (two fee changes), approved and rejected requests. */
async function writeChangeRequests(run: Run): Promise<void> {
	const { tx, now } = run
	const [channel] = await tx
		.select()
		.from(paymentChannels)
		.where(eq(paymentChannels.code, "bancnet"))
	const pending = ["YV-FAX", "MENINGO-VAX"]
	for (const [index, code] of pending.entries()) {
		const serviceInfo = run.services.get(code)
		if (!serviceInfo) continue
		const feeCentavos = serviceInfo.feeCentavos + 20000
		const at = new Date(now.getTime() - (index + 1) * 5 * HOUR)
		await tx.insert(changeRequests).values({
			type: "service_fee",
			targetId: String(serviceInfo.id),
			targetLabel: serviceInfo.name,
			payload: { serviceId: serviceInfo.id, feeCentavos },
			oldValue: { feeCentavos: serviceInfo.feeCentavos },
			newValue: { feeCentavos },
			status: "pending",
			requestedBy: BASE_ADMIN_ID,
			createdAt: at,
			updatedAt: at,
		})
		run.audit.push({
			key: `change_request.submit:fee:${code}`,
			domain: "settings",
			action: "change_request.submit",
			actorId: BASE_ADMIN_ID,
			targetType: "change_request",
			targetId: `service_fee:${serviceInfo.id}`,
			newValue: { feeCentavos },
			createdAt: at,
		})
	}

	const decided: Array<{
		key: string
		type: "payment_channel" | "policy_value"
		targetId: string
		targetLabel: string
		payload: Record<string, unknown>
		oldValue: Record<string, unknown>
		newValue: Record<string, unknown>
		status: "approved" | "rejected"
		daysAgo: number
	}> = [
		{
			key: "channel-fee",
			type: "payment_channel",
			targetId: "bancnet",
			targetLabel: channel?.name ?? "BancNet",
			payload: {
				code: "bancnet",
				name: channel?.name ?? "BancNet",
				providerCode: null,
				convenienceFeeCentavos: 1000,
				convenienceFeeBps: 0,
				isEnabled: false,
			},
			oldValue: { convenienceFeeCentavos: 0 },
			newValue: { convenienceFeeCentavos: 1000 },
			status: "approved",
			daysAgo: 40,
		},
		{
			key: "hold-minutes",
			type: "policy_value",
			targetId: "booking.hold_minutes",
			targetLabel: "Payment hold (minutes)",
			payload: { key: "booking.hold_minutes", value: 15 },
			oldValue: { value: 60 },
			newValue: { value: 15 },
			status: "rejected",
			daysAgo: 20,
		},
	]
	for (const request of decided) {
		const at = new Date(now.getTime() - request.daysAgo * DAY)
		const decidedAt = new Date(at.getTime() + 4 * HOUR)
		await tx.insert(changeRequests).values({
			type: request.type,
			targetId: request.targetId,
			targetLabel: request.targetLabel,
			payload: request.payload,
			oldValue: request.oldValue,
			newValue: request.newValue,
			status: request.status,
			requestedBy: BASE_ADMIN_ID,
			decidedBy: DEMO_STAFF_IDS.admin2,
			decidedAt,
			rejectionReason:
				request.status === "rejected" ? "Demo: 15 minutes is too short for GCash" : null,
			createdAt: at,
			updatedAt: decidedAt,
		})
		run.audit.push(
			{
				key: `change_request.submit:${request.key}`,
				domain: "settings",
				action: "change_request.submit",
				actorId: BASE_ADMIN_ID,
				targetType: "change_request",
				targetId: `${request.type}:${request.targetId}`,
				newValue: request.newValue,
				createdAt: at,
			},
			{
				key: `change_request.decide:${request.key}`,
				domain: "settings",
				action: request.status === "approved" ? "change_request.approve" : "change_request.reject",
				actorId: DEMO_STAFF_IDS.admin2,
				targetType: "change_request",
				targetId: `${request.type}:${request.targetId}`,
				newValue: { status: request.status },
				createdAt: decidedAt,
			}
		)
	}
}

/** Sign-ins, failed sign-ins and configuration changes (RON-283 AC5). */
function authAndConfigurationAudit(run: Run): void {
	const { now, rng } = run
	const staff = [BASE_ADMIN_ID, ...DEMO_STAFF.filter(s => !s.disabled).map(s => s.id)]
	for (let daysAgo = HISTORY_DAYS; daysAgo >= 0; daysAgo -= 14) {
		for (const userId of staff) {
			const at = new Date(now.getTime() - daysAgo * DAY - rng.int(1, 8 * 60) * MINUTE)
			run.audit.push({
				key: `auth.session:${userId}:${daysAgo}`,
				domain: "auth",
				action: "session.created",
				actorId: userId,
				targetType: "user",
				targetId: userId,
				createdAt: at,
			})
		}
		const target = rng.pick(staff)
		run.audit.push({
			key: `auth.failed:${daysAgo}`,
			domain: "auth",
			action: "sign_in.failed",
			outcome: "denied",
			actorId: target,
			targetType: "user",
			targetId: target,
			reason: "wrong password",
			createdAt: new Date(now.getTime() - daysAgo * DAY - 9 * HOUR),
		})
	}

	const configuredAt = new Date(now.getTime() - (HISTORY_DAYS + 5) * DAY)
	for (const [index, [key, value]] of DEMO_POLICY_VALUES.entries()) {
		run.audit.push({
			key: `policy.update:${key}`,
			domain: "settings",
			action: "policy.update",
			actorId: BASE_ADMIN_ID,
			targetType: "policy",
			targetId: key,
			oldValue: { value: null, isDefault: true },
			newValue: { value },
			createdAt: new Date(configuredAt.getTime() + index * MINUTE),
		})
	}
	for (const [index, demoService] of DEMO_SERVICES.entries()) {
		const serviceInfo = run.services.get(demoService.code)
		if (!serviceInfo) continue
		run.audit.push({
			key: `service.configure:${demoService.code}`,
			domain: "services",
			action: demoService.existing ? "service.fee.update" : "service.create",
			actorId: BASE_ADMIN_ID,
			targetType: "service",
			targetId: String(serviceInfo.id),
			newValue: { feeCentavos: demoService.feeCentavos, isActive: demoService.isActive },
			createdAt: new Date(configuredAt.getTime() + (30 + index) * MINUTE),
		})
	}
	for (const [index, code] of (["gcash", "maya", "card"] as const).entries()) {
		run.audit.push({
			key: `payment_channel.update:${code}`,
			domain: "payments",
			action: "payment_channel.update",
			actorId: BASE_ADMIN_ID,
			targetType: "payment_channel",
			targetId: code,
			newValue: { providerCode: DEMO_CHANNEL_PROVIDERS[code] },
			createdAt: new Date(configuredAt.getTime() + (60 + index) * MINUTE),
		})
	}
}

/**
 * The state `writeBooking` needs. `rngSeed` names the deterministic random
 * stream (the history keeps its original one).
 */
export async function loadRun(
	context: SeedContext,
	rngSeed = "qsps-demo-history-v1"
): Promise<Run> {
	const { tx, now, today } = context
	const serviceRows = await tx
		.select({
			id: services.id,
			code: services.code,
			name: services.name,
			feeCentavos: services.feeCentavos,
			documentType: services.documentType,
		})
		.from(services)
	const capacityByCode = new Map(DEMO_SERVICES.map(s => [s.code, s.capacity]))
	const locationRows = await tx
		.select({ id: locations.id, code: locations.code, name: locations.name })
		.from(locations)
		.where(inArray(locations.code, [...DEMO_LOCATION_CODES]))
	const people = new Map<string, PersonInfo>()
	for (const person of [...DEMO_CLIENTS, ...HISTORY_CLIENTS]) {
		people.set(person.id, {
			id: person.id,
			name: person.name,
			email: person.email,
			birthDate: person.birthDate ?? null,
			gender: person.gender ?? null,
		})
	}
	const acceptanceDocs = (
		await tx
			.select({
				id: policyDocuments.id,
				effectiveFrom: policyDocuments.effectiveFrom,
				withdrawnAt: policyDocuments.withdrawnAt,
				requiresAcceptance: policyDocuments.requiresAcceptance,
				documentKey: policyDocuments.documentKey,
			})
			.from(policyDocuments)
			.where(inArray(policyDocuments.documentKey, Object.values(DEMO_POLICY_KEYS)))
	)
		.filter(row => row.requiresAcceptance)
		.map(row => ({
			id: row.id,
			effectiveFrom: row.effectiveFrom,
			withdrawn: row.withdrawnAt !== null,
		}))

	return {
		tx,
		now,
		today,
		rng: new SeedRandom(rngSeed),
		services: new Map(
			serviceRows.map(row => [row.code, { ...row, capacity: capacityByCode.get(row.code) ?? 4 }])
		),
		locationIds: new Map(locationRows.map(row => [row.code, row.id])),
		locationNames: new Map(locationRows.map(row => [row.code, row.name])),
		people,
		slotIds: new Map(),
		slotIncrements: new Map(),
		documentNumbers: new Map(),
		acceptanceDocs,
		bookingIdByKey: new Map(),
		writtenPayments: [],
		audit: [],
		sampleTokens: {},
		revokeNextDocument: true,
		counts: { bookings: 0, documents: 0, notifications: 0 },
	}
}

export const transactionsModule: SeedModule = {
	name: "transactions",
	async run(context) {
		const { tx, summary } = context
		const seeded = await tx
			.select({ id: bookings.id })
			.from(bookings)
			.where(like(bookings.clientId, "demo-client-%"))
			.limit(1)
		if (seeded.length > 0) {
			summary["transactions"] = "history already present, skipped"
			return
		}

		const run = await loadRun(context)
		const historyClients = [...run.people.values()].filter(
			person =>
				person.id.match(/^demo-client-\d+$/) ||
				["demo-client-verified", "demo-client-mfa", "demo-client-mobile"].includes(person.id)
		)

		// 13 months of weekday history at the four stations.
		let sequence = 0
		for (let daysAgo = HISTORY_DAYS; daysAgo >= 1; daysAgo -= 1) {
			const day = addDays(run.today, -daysAgo)
			if (weekday(day) === 0 || weekday(day) === 6) continue
			for (const locationCode of DEMO_LOCATION_CODES) {
				const count =
					locationCode === "MNL"
						? run.rng.int(1, 2)
						: locationCode === "CEB"
							? run.rng.int(0, 1)
							: run.rng.chance(0.35)
								? 1
								: 0
				for (let index = 0; index < count; index += 1) {
					sequence += 1
					await writeBooking(
						run,
						historyPlan(run, `history:${sequence}`, day, locationCode, historyClients)
					)
				}
			}
		}

		// Today's queues and upcoming work. The rebooking target is written
		// before the exception that points at it.
		const current = currentPlans(run, historyClients)
		current.sort(
			(a, b) =>
				Number(b.key === "current:exception:rebooked-target") -
				Number(a.key === "current:exception:rebooked-target")
		)
		for (const plan of current) await writeBooking(run, plan)

		await applySlotCounts(run)
		await applyDocumentSequences(run)
		summary["transactions: collection reports"] = await writeCollectionReports(run)
		await writeCashierSessions(run)
		await writeChangeRequests(run)
		authAndConfigurationAudit(run)
		summary["transactions: bookings"] = run.counts.bookings
		summary["transactions: documents"] = run.counts.documents
		summary["transactions: audit entries"] = await writeSeedAuditEntries(tx, run.audit)
		summary["sample valid document"] =
			`${run.sampleTokens.validNumber ?? "-"} → /verify/${run.sampleTokens.valid ?? "-"}`
		summary["sample revoked document"] =
			`${run.sampleTokens.revokedNumber ?? "-"} → /verify/${run.sampleTokens.revoked ?? "-"}`
	},
}
