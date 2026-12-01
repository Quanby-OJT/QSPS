import { ConflictException, Inject, Injectable, NotFoundException, Optional } from "@nestjs/common"
import { timingSafeEqual } from "node:crypto"
import { ORPCError } from "@orpc/server"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"

import type {
	BiologicalCertificationDetails,
	BiologicalPermitDetails,
	DocumentSummary,
	DocumentVerification,
	HaccpDetails,
	HumanRemainsDetails,
	IcvIssueDetails,
	IssueDocumentInput,
	LegacyManualVerificationInput,
	LegacyQrVerificationInput,
	ManualVerificationInput,
	MedicalExemptionDetails,
	MyDocuments,
	ReissueDocumentInput,
	SanitaryPermitDetails,
	ShipSanitationDetails,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	documents,
	documentSequences,
	locations,
	scheduleSlots,
	services,
	users,
	userScopes,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { NotificationService } from "@/common/notifications/notification.service"
import { PdfService } from "@/common/pdf/pdf.service"
import type { RbacService } from "@/common/rbac/rbac.service"
import { inScope, NATIONWIDE_SCOPE, type ResolvedScope } from "@/common/scope/scope-match"
import type { ScopeService } from "@/common/scope/scope.service"
import { env } from "@/config/env.config"
import { readableAnswers } from "@/modules/v1/forms/form-answers-display"

import { BookingService, type Transaction } from "../bookings/bookings.service"
import type { LegacyDocumentInput, LegacyImportOutcome } from "../migration/import-rules"
import { newVerificationToken } from "../payments/receipt-number"
import {
	isPeItem,
	PE_DOCUMENT_TYPE,
	PE_SERVICE_CODE,
	peEvaluation,
} from "../processing/steps/pe-results"
import { buildCrt10Document, isCrt10Service } from "./crt10-results"
import { hasExpired } from "./document-expiry"
import { formatDocumentNumber } from "./document-number"
import type { PdfExtras, RenderableDocumentType } from "./document-types/document-type"
import { WATER_ANALYSIS_DOCUMENT_TYPE } from "./document-types/food-export-water"
import { peMedicalCertificate } from "./document-types/pe-medical-certificate"
import { MissingAnswerError } from "./document-types/questionnaire-answers"
import {
	biologicalCertification,
	biologicalPermit,
	documentTypeFor,
	foodSafetyTraining,
	haccp,
	humanRemains,
	icvRecord,
	isVaccinationType,
	medicalExemption,
	sanitaryPermit,
	serviceDocumentTypeFor,
	shipSanitation,
} from "./document-types/registry"
import {
	GenericLegacyQrResolver,
	LEGACY_QR_RESOLVER,
	type LegacyQrResolver,
} from "./legacy-qr-resolver"
import { holderNameOf, maskName } from "./mask-name"
import { openPayload, parsePayloadKey, payloadAad, sealPayload } from "./payload-cipher"
import { PE_RBAC, PE_SCOPE } from "./pe-access.tokens"

const AUDIT_DOMAIN_CERTIFICATES = "certificates"

/**
 * Same rules as `DocumentTokenSchema` and `ManualVerificationSchema` in
 * @repo/contracts. Kept here because backend Jest cannot load that package's
 * runtime exports (see manila-time.ts).
 */
const DOCUMENT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/
const VERIFICATION_CODE_LENGTH = 8
const VERIFICATION_CODE_PATTERN = /^[A-Za-z0-9_-]{8}$/

/** One answer for every miss, so a lookup reveals nothing about why it failed. */
function noRecord(): ORPCError<"NOT_FOUND", unknown> {
	return new ORPCError("NOT_FOUND", { message: "No record found" })
}

/** Constant-time comparison of the code under the QR code with the token's tail. */
function codeMatches(token: string, code: string): boolean {
	const tail = Buffer.from(token.slice(-VERIFICATION_CODE_LENGTH))
	const given = Buffer.from(code)
	return tail.length === given.length && timingSafeEqual(tail, given)
}

/**
 * The details staff sent must be for the document this Service issues (CRT-5),
 * so a vaccination batch number cannot end up on a Sanitary Permit.
 */
function requireServiceType(
	issued: RenderableDocumentType,
	sent: RenderableDocumentType,
	serviceName: string
): void {
	if (issued.type !== sent.type) {
		throw new ORPCError("CONFLICT", {
			message: `${serviceName} issues the ${issued.title}, so it cannot get a ${sent.title}.`,
		})
	}
}

/** What staff still have to enter, for a Service that issues `serviceType`. */
function missingDetailsMessage(serviceType: RenderableDocumentType): string {
	if (serviceType.type === sanitaryPermit.type) {
		return "Enter the dates the Sanitary Permit is valid from and until."
	}
	if (serviceType.type === shipSanitation.type) {
		return "Enter the inspection findings and the dates the certificate is valid from and until."
	}
	if (serviceType.type === haccp.type) {
		return "Enter the dates the HACCP Certificate is valid from and until."
	}
	if (serviceType.type === biologicalPermit.type) {
		return "Enter the dates the Biological Substance Permit is valid from and until."
	}
	if (serviceType.type === humanRemains.type || serviceType.type === biologicalCertification.type) {
		return `Issue the ${serviceType.title} from the item; its details come from the client's application form.`
	}
	return "Enter the vaccine batch number and the vaccinator, or record the medical exemption."
}

/**
 * Builds a payload from the client's questionnaire answers (CRT-5). A missing
 * answer is for the client or the officer to fix, so it answers 409 with the
 * question named, not a 500.
 */
function fromAnswers<T>(build: () => T): T {
	try {
		return build()
	} catch (error) {
		if (error instanceof MissingAnswerError) {
			throw new ORPCError("CONFLICT", { message: error.message })
		}
		throw error
	}
}

/** The key that encrypts sensitive payloads (CRT-7). Read only when one is needed, so other types never need it. */
function payloadKey(): Buffer {
	return parsePayloadKey(env.DOCUMENT_PAYLOAD_KEY)
}

/**
 * The payload as it is saved (CRT-7): encrypted for a sensitive type, bound to the
 * document's own type and number, and unchanged for every other type.
 */
function storedPayload(
	type: RenderableDocumentType,
	documentNumber: string,
	payload: Record<string, unknown>
): Record<string, unknown> {
	return type.sensitive
		? sealPayload(payload, payloadKey(), payloadAad(type.type, documentNumber))
		: payload
}

/**
 * The payload of a saved document, ready to print or read (CRT-7): decrypted when it was
 * saved encrypted. A payload that is not encrypted (every other type, and anything
 * saved before CRT-7) is returned as it is and needs no key. Called only after the
 * permission and Scope checks, so a caller who may not see a document never causes
 * it to be decrypted.
 */
function readablePayload(row: {
	documentType: string
	documentNumber: string
	payload: Record<string, unknown>
}): Record<string, unknown> {
	return openPayload(row.payload, payloadKey, payloadAad(row.documentType, row.documentNumber))
}

/** MIG-4: the holder's birth date (YYYY-MM-DD) from a payload, or null when it has none. */
function holderBirthDateOf(payload: Record<string, unknown>): string | null {
	const holder = payload.holder
	if (holder && typeof holder === "object" && "birthDate" in holder) {
		const birthDate = (holder as { birthDate?: unknown }).birthDate
		if (typeof birthDate === "string") return birthDate.slice(0, 10)
	}
	return null
}

/** The public page a document's QR code points to (built in CRT-2, Flow D step 5). */
export function documentVerifyUrl(token: string): string {
	return `${env.APP_WEB_URL}/verify/${token}`
}

export interface IssueRequest {
	bookingItemId: number
	/** The officer issuing; for auto-issue, whoever made the item cleared (officer, approver or override). */
	actorId: string
	/** What staff typed for the Service's own document (the vaccination record). */
	details?: IcvIssueDetails | null
	/**
	 * CRT-3: the client is medically exempt, so a Medical Exemption Certificate
	 * is issued instead of the vaccination record. Give this or `details`.
	 */
	exemption?: MedicalExemptionDetails | null
	/** CRT-5: the validity of a Sanitary Permit. The establishment comes from the questionnaire. */
	sanitaryPermit?: SanitaryPermitDetails | null
	/** CRT-5: the findings and validity of a Ship Sanitation Certificate. */
	shipSanitation?: ShipSanitationDetails | null
	/** CRT-6: the validity of a HACCP Certificate. The establishment comes from the questionnaire. */
	haccp?: HaccpDetails | null
	/** CRT-7: a Human Remains Certificate. Staff type nothing; an empty object asks for it. */
	humanRemains?: HumanRemainsDetails | null
	/** CRT-7: a Biological Substance Certification. Staff type nothing; an empty object asks for it. */
	biologicalCertification?: BiologicalCertificationDetails | null
	/** CRT-7: the validity of a Biological Substance Permit. The substance comes from the questionnaire. */
	biologicalPermit?: BiologicalPermitDetails | null
	now?: Date
}

/** A print of an existing document (CRT-3). */
export interface PrintResult {
	fileName: string
	pdf: Buffer
	/** How many times the document has been printed, this print included. */
	printCount: number
}

export interface IssueResult {
	document: DocumentSummary
	/** False when the item already had a valid document, which is returned instead. */
	created: boolean
}

/**
 * Documents (CRT-1, Flow D steps 1 to 4). The only code that writes
 * `documents` and `document_sequences`. Item and Booking status changes go
 * through `BookingService` (DOMAIN-MODEL.md section 6).
 */
@Injectable()
export class DocumentService {
	constructor(
		private readonly auditService: AuditService,
		private readonly bookingService: BookingService,
		private readonly pdfService: PdfService,
		@Optional()
		@Inject(PE_RBAC)
		private readonly peRbac?: Pick<RbacService, "getMissingPermissions" | "recordPermissionDenial">,
		@Optional() @Inject(PE_SCOPE) private readonly peScope?: Pick<ScopeService, "assert">,
		// MIG-4: reads a legacy QR code. MIG-5 provides the real format; until then the generic one.
		@Optional()
		@Inject(LEGACY_QR_RESOLVER)
		private readonly legacyQrResolver: LegacyQrResolver = new GenericLegacyQrResolver()
	) {}

	async assertPeClearancePermission(bookingItemId: number, actorId: string): Promise<void> {
		if (!(await isPeItem(db, bookingItemId))) return

		const required = ["processing.assessments:perform", "certificates.documents:issue"]
		const missing = this.peRbac
			? await this.peRbac.getMissingPermissions(actorId, required)
			: required
		if (missing.length === 0) return

		await this.peRbac?.recordPermissionDenial({
			actorId,
			route: "DocumentService.assertPeClearancePermission",
			requiredPermissions: required,
			missingPermissions: missing,
		})
		throw new ORPCError("FORBIDDEN", {
			message: "You do not have permission to issue a Physical Examination certificate",
		})
	}

	private async assertCrt10ClearancePermission(actorId: string): Promise<void> {
		const required = ["certificates.documents:issue"]
		const missing = this.peRbac
			? await this.peRbac.getMissingPermissions(actorId, required)
			: required
		if (missing.length === 0) return

		await this.peRbac?.recordPermissionDenial({
			actorId,
			route: "DocumentService.assertCrt10ClearancePermission",
			requiredPermissions: required,
			missingPermissions: missing,
		})

		throw new ORPCError("FORBIDDEN", {
			message: "You do not have permission to issue this certificate",
		})
	}

	/**
	 * Issue the document for one cleared Booking Item, in the caller's
	 * transaction (Flow D steps 2 to 4).
	 *
	 * Locks the item, returns its existing valid document if there is one (so
	 * issuing twice is harmless; a partial unique index backs this up), refuses
	 * an item that is not `cleared`, then takes the next number for the type and
	 * Location under a row lock. The document, the item's move to `issued`, the
	 * Booking's move to `completed` when every item is final, and the audit
	 * entries commit together or not at all.
	 */
	async issue(tx: Transaction, request: IssueRequest): Promise<IssueResult> {
		const now = request.now ?? new Date()

		const [item] = await tx
			.select({
				id: bookingItems.id,
				status: bookingItems.status,
				bookingId: bookingItems.bookingId,
				serviceId: bookingItems.serviceId,
				locationId: bookingItems.locationId,
			})
			.from(bookingItems)
			.where(eq(bookingItems.id, request.bookingItemId))
			.for("update")
		if (!item) {
			throw new ORPCError("NOT_FOUND", { message: "Booking item not found" })
		}

		const existing = await this.validDocumentFor(tx, item.id)
		if (existing) return { document: existing, created: false }

		if (item.status !== "cleared") {
			throw new ORPCError("CONFLICT", {
				message: `Only a cleared item can get a document; this item is ${item.status.replaceAll("_", " ")}`,
			})
		}

		const [context] = await tx
			.select({
				documentType: services.documentType,
				serviceCode: services.code,
				serviceName: services.name,
				locationCode: locations.code,
				locationName: locations.name,
				referenceNumber: bookings.referenceNumber,
				holderName: users.name,
				holderBirthDate: users.birthDate,
				holderGender: users.gender,
				holderNationality: users.nationality,
				sessionStartsAt: scheduleSlots.startsAt,
				sessionEndsAt: scheduleSlots.endsAt,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, bookingItems.locationId))
			.innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.innerJoin(users, eq(users.id, bookings.clientId))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(eq(bookingItems.id, item.id))
			.limit(1)
		if (!context) {
			throw new ORPCError("NOT_FOUND", { message: "Booking item not found" })
		}

		const serviceType = serviceDocumentTypeFor(context.documentType)
		if (!serviceType) {
			throw new ORPCError("CONFLICT", {
				message: `${context.serviceName} does not issue a document QSPS can generate yet`,
			})
		}
		const issueContext = {
			holder: {
				name: context.holderName,
				birthDate: context.holderBirthDate,
				gender: context.holderGender,
				nationality: context.holderNationality,
			},
			serviceName: context.serviceName,
			locationName: context.locationName,
			issuedAt: now,
			// CRT-6: the seminar session or audit slot the item is booked into.
			session: { startsAt: context.sessionStartsAt, endsAt: context.sessionEndsAt },
		}

		// CRT-3: an exempt client gets a Medical Exemption Certificate, with its
		// own number series and QR code, instead of the vaccination record.
		let type: RenderableDocumentType
		let payload: Record<string, unknown>
		let validUntil: string | null
		if (context.serviceCode === PE_SERVICE_CODE || serviceType.type === PE_DOCUMENT_TYPE) {
			if (context.serviceCode !== PE_SERVICE_CODE || serviceType.type !== PE_DOCUMENT_TYPE) {
				throw new ORPCError("CONFLICT", {
					message: "The Physical Examination Service and document type do not match",
				})
			}
			if (
				request.details ||
				request.exemption ||
				request.sanitaryPermit ||
				request.shipSanitation ||
				request.haccp
			) {
				throw new ORPCError("BAD_REQUEST", {
					message: "The Physical Examination certificate uses the recorded evaluation",
				})
			}
			const evaluation = await peEvaluation(tx, item.id)
			if (evaluation.outcome !== "Fit") {
				throw new ORPCError("CONFLICT", {
					message: "Only a Fit evaluation can receive a medical certificate",
				})
			}
			type = peMedicalCertificate
			payload = peMedicalCertificate.buildPayload(issueContext, undefined)
			validUntil = peMedicalCertificate.validUntil(undefined)
		} else if (isCrt10Service(context.serviceCode)) {
			if (
				request.details ||
				request.exemption ||
				request.sanitaryPermit ||
				request.shipSanitation ||
				request.haccp ||
				request.humanRemains ||
				request.biologicalCertification ||
				request.biologicalPermit
			) {
				throw new ORPCError("BAD_REQUEST", {
					message: "This certificate uses the information already recorded on the booking item",
				})
			}
			const generated = await buildCrt10Document(
				tx,
				{ id: item.id, serviceId: item.serviceId },
				{ code: context.serviceCode, documentType: context.documentType },
				issueContext
			)
			type = generated.type
			payload = generated.payload
			validUntil = generated.validUntil
		} else if (request.exemption) {
			if (!isVaccinationType(serviceType.type)) {
				throw new ORPCError("CONFLICT", {
					message: `A medical exemption applies only to a vaccination; ${context.serviceName} is not one`,
				})
			}
			type = medicalExemption
			payload = medicalExemption.buildPayload(issueContext, request.exemption)
			validUntil = medicalExemption.validUntil(request.exemption)
		} else if (request.details) {
			requireServiceType(serviceType, icvRecord, context.serviceName)
			type = icvRecord
			payload = icvRecord.buildPayload(issueContext, request.details)
			validUntil = icvRecord.validUntil(request.details)
		} else if (request.sanitaryPermit) {
			// CRT-5: the establishment comes from the client's answers, the validity from staff.
			requireServiceType(serviceType, sanitaryPermit, context.serviceName)
			const answers = await readableAnswers(tx, item.id)
			const sanitaryDetails = request.sanitaryPermit
			type = sanitaryPermit
			payload = fromAnswers(() =>
				sanitaryPermit.buildPayload({ ...issueContext, answers }, sanitaryDetails)
			)
			validUntil = sanitaryPermit.validUntil(sanitaryDetails)
		} else if (request.shipSanitation) {
			// CRT-5: the vessel comes from the client's answers, the findings and validity from staff.
			requireServiceType(serviceType, shipSanitation, context.serviceName)
			const answers = await readableAnswers(tx, item.id)
			const shipDetails = request.shipSanitation
			type = shipSanitation
			payload = fromAnswers(() =>
				shipSanitation.buildPayload({ ...issueContext, answers }, shipDetails)
			)
			validUntil = shipSanitation.validUntil(shipDetails)
		} else if (request.haccp) {
			// CRT-6: the establishment comes from the client's answers, the validity from staff.
			requireServiceType(serviceType, haccp, context.serviceName)
			const answers = await readableAnswers(tx, item.id)
			const haccpDetails = request.haccp
			type = haccp
			payload = fromAnswers(() => haccp.buildPayload({ ...issueContext, answers }, haccpDetails))
			validUntil = haccp.validUntil(haccpDetails)
		} else if (request.humanRemains) {
			// CRT-7: the deceased, the consignee and the transport come from the client's answers.
			requireServiceType(serviceType, humanRemains, context.serviceName)
			const answers = await readableAnswers(tx, item.id)
			const remainsDetails = request.humanRemains
			type = humanRemains
			payload = fromAnswers(() =>
				humanRemains.buildPayload({ ...issueContext, answers }, remainsDetails)
			)
			validUntil = humanRemains.validUntil(remainsDetails)
		} else if (request.biologicalCertification) {
			// CRT-7: the substance, quantity, origin and destination come from the client's answers.
			requireServiceType(serviceType, biologicalCertification, context.serviceName)
			const answers = await readableAnswers(tx, item.id)
			const certificationDetails = request.biologicalCertification
			type = biologicalCertification
			payload = fromAnswers(() =>
				biologicalCertification.buildPayload({ ...issueContext, answers }, certificationDetails)
			)
			validUntil = biologicalCertification.validUntil(certificationDetails)
		} else if (request.biologicalPermit) {
			// CRT-7: the substance comes from the client's answers, the validity from staff.
			requireServiceType(serviceType, biologicalPermit, context.serviceName)
			const answers = await readableAnswers(tx, item.id)
			const permitDetails = request.biologicalPermit
			type = biologicalPermit
			payload = fromAnswers(() =>
				biologicalPermit.buildPayload({ ...issueContext, answers }, permitDetails)
			)
			validUntil = biologicalPermit.validUntil(permitDetails)
		} else if (serviceType.type === foodSafetyTraining.type) {
			// CRT-6: staff type nothing. The participant, the seminar and the session
			// come from the booking, so a whole roster can be issued in one go.
			const answers = await readableAnswers(tx, item.id)
			type = foodSafetyTraining
			payload = foodSafetyTraining.buildPayload({ ...issueContext, answers }, undefined)
			validUntil = foodSafetyTraining.validUntil(undefined)
		} else {
			throw new ORPCError("BAD_REQUEST", { message: missingDetailsMessage(serviceType) })
		}

		const sequence = await this.nextNumber(tx, type.type, item.locationId, now)
		const documentNumber = formatDocumentNumber(
			type.numberPrefix,
			context.locationCode,
			now,
			sequence
		)
		const [created] = await tx
			.insert(documents)
			.values({
				bookingItemId: item.id,
				documentType: type.type,
				documentNumber,
				verificationToken: newVerificationToken(),
				issuingLocationId: item.locationId,
				issuedBy: request.actorId,
				issuedAt: now,
				validUntil,
				status: "valid",
				source: "qsps",
				payload: storedPayload(type, documentNumber, payload),
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: documents.id })
		if (!created) {
			throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The document could not be saved" })
		}

		await this.bookingService.transitionItem(tx, item.id, "issued", {
			actorId: request.actorId,
			allowedFrom: ["cleared"],
			now,
		})
		await this.bookingService.completeIfAllItemsFinal(tx, item.bookingId, request.actorId, now)

		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_CERTIFICATES,
				action: "document.issue",
				actorId: request.actorId,
				targetType: "document",
				targetId: String(created.id),
				oldValue: null,
				// The payload holds personal data; the audit keeps only what identifies the document.
				newValue: {
					bookingItemId: item.id,
					documentType: type.type,
					documentNumber,
					issuingLocationId: item.locationId,
				},
			},
			tx
		)

		await NotificationService.enqueue(
			tx,
			item.bookingId,
			"document_ready",
			`document:${created.id}:issued`
		)
		return {
			document: {
				id: created.id,
				documentType: type.type as DocumentSummary["documentType"],
				documentNumber,
				status: "valid",
				issuedAt: now,
				validUntil,
				serviceName: context.serviceName,
				locationName: context.locationName,
				referenceNumber: context.referenceNumber,
			},
			created: true,
		}
	}

	/**
	 * Auto-issue on clearance (CRT-1). Called by the processing module inside
	 * the transaction that clears the item. Returns null when the Service has
	 * auto-issue off or issues no document. When it does auto-issue, the staff
	 * details are required, so a missing batch number rolls the clearance back.
	 *
	 * CRT-3: with `exemption`, the Medical Exemption Certificate is issued
	 * instead. An exemption on a Service that does not auto-issue is refused, so
	 * it is never silently dropped; staff issue it from the item afterwards.
	 */
	async issueOnClearance(tx: Transaction, request: IssueRequest): Promise<IssueResult | null> {
		const [service] = await tx
			.select({
				autoIssue: services.autoIssue,
				documentType: services.documentType,
				code: services.code,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.where(eq(bookingItems.id, request.bookingItemId))
			.limit(1)
		if (service?.code === PE_SERVICE_CODE) {
			if (!service.autoIssue || service.documentType !== PE_DOCUMENT_TYPE) {
				throw new ORPCError("CONFLICT", {
					message: "Enable the medical certificate for Physical Examination before clearing",
				})
			}
			return this.issue(tx, request)
		}
		if (service && isCrt10Service(service.code)) {
			if (!service.autoIssue) return null
			await this.assertCrt10ClearancePermission(request.actorId)
			return this.issue(tx, request)
		}
		// Sanitation
		// documents need validity dates (and findings) that clearing cannot carry,
		// so staff issue them afterwards even if an admin switches auto-issue on.
		if (
			!service?.autoIssue ||
			!serviceDocumentTypeFor(service.documentType) ||
			service.documentType !== icvRecord.type
		) {
			if (request.exemption) {
				throw new ORPCError("BAD_REQUEST", {
					message:
						"This service does not issue its certificate on clearance. Clear the item first, then issue the Medical Exemption Certificate from the item.",
				})
			}
			return null
		}

		if (!request.details && !request.exemption) {
			throw new ORPCError("BAD_REQUEST", {
				message:
					"This service issues its certificate on clearance. Enter the vaccine batch number and the vaccinator, or record the medical exemption.",
			})
		}
		return this.issue(tx, request)
	}

	/**
	 * Staff issue a document as a separate step (Services with auto-issue off).
	 * The item must be at the caller's Location; anything else answers 404 and
	 * an attempt on an item that exists is audited as denied.
	 */
	async issueAsStaff(input: IssueDocumentInput, actorId: string | null): Promise<DocumentSummary> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to issue documents" })
		}

		const [item] = await db
			.select({
				id: bookingItems.id,
				locationId: bookingItems.locationId,
				serviceCategoryId: services.serviceCategoryId,
				serviceCode: services.code,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.where(eq(bookingItems.id, input.bookingItemId))
			.limit(1)
		if (!item) {
			throw new ORPCError("NOT_FOUND", { message: "Booking item not found at your location" })
		}

		if (item.serviceCode === PE_SERVICE_CODE || isCrt10Service(item.serviceCode)) {
			if (!this.peScope) {
				throw new ORPCError("NOT_FOUND", { message: "Booking item not found" })
			}
			await this.peScope.assert(actorId, item, {
				type: "booking_item",
				id: item.id,
				notFoundMessage: "Booking item not found",
			})
			if (item.serviceCode === PE_SERVICE_CODE) {
				await this.assertPeClearancePermission(item.id, actorId)
			}
		} else {
			const locationId = await this.staffLocationId(actorId)
			if (locationId !== item.locationId) {
				await this.auditService.record({
					domain: AUDIT_DOMAIN_CERTIFICATES,
					action: "document.issue",
					outcome: "denied",
					actorId,
					targetType: "booking_item",
					targetId: String(item.id),
					reason: locationId === null ? "no_location" : "outside_scope",
				})
				throw new ORPCError("NOT_FOUND", { message: "Booking item not found at your location" })
			}
		}

		const result = await db.transaction(tx =>
			this.issue(tx, {
				bookingItemId: item.id,
				actorId,
				details: input.details,
				exemption: input.exemption,
				sanitaryPermit: input.sanitaryPermit,
				shipSanitation: input.shipSanitation,
				haccp: input.haccp,
				humanRemains: input.humanRemains,
				biologicalCertification: input.biologicalCertification,
				biologicalPermit: input.biologicalPermit,
			})
		)
		return result.document
	}

	/** The signed-in client's documents, newest first (My Documents). */
	async listMine(actorId: string | null): Promise<MyDocuments> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to see your documents" })
		}
		const rows = await db
			.select({
				id: documents.id,
				documentType: documents.documentType,
				documentNumber: documents.documentNumber,
				status: documents.status,
				issuedAt: documents.issuedAt,
				validUntil: documents.validUntil,
				serviceName: services.name,
				locationName: locations.name,
				referenceNumber: bookings.referenceNumber,
			})
			.from(documents)
			.innerJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, documents.issuingLocationId))
			.where(eq(bookings.clientId, actorId))
			.orderBy(desc(documents.issuedAt), desc(documents.id))

		return {
			documents: rows.map(row => ({
				...row,
				documentType: row.documentType as DocumentSummary["documentType"],
			})),
		}
	}

	/**
	 * The PDF for one document, for the client who owns it. Rendered on demand
	 * from `documents.payload`; never stored. Anyone else gets the same 404,
	 * and the attempt is audited.
	 */
	async renderForOwner(
		documentId: number,
		actorId: string | null
	): Promise<{ fileName: string; pdf: Buffer }> {
		const [row] = await db
			.select({
				documentNumber: documents.documentNumber,
				documentType: documents.documentType,
				status: documents.status,
				verificationToken: documents.verificationToken,
				payload: documents.payload,
				clientId: bookings.clientId,
			})
			.from(documents)
			.innerJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.where(eq(documents.id, documentId))
			.limit(1)

		const type = documentTypeFor(row?.documentType)
		if (!row || !actorId || row.clientId !== actorId || !type) {
			if (actorId) {
				await this.auditService.record({
					domain: AUDIT_DOMAIN_CERTIFICATES,
					action: "document.read",
					outcome: "denied",
					actorId,
					targetType: "document",
					targetId: String(documentId),
					reason: row ? "not_owner" : "not_found",
				})
			}
			throw new NotFoundException("Document not found")
		}

		const verifyUrl = documentVerifyUrl(row.verificationToken)
		const qrPng = await this.pdfService.qrPng(verifyUrl)
		const payload = readablePayload(row)
		const pdf = await this.pdfService.render(
			{ title: `${type.title} ${row.documentNumber}` },
			doc =>
				type.draw(doc, payload, {
					documentNumber: row.documentNumber,
					status: row.status,
					verifyUrl,
					qrPng,
				})
		)
		return { fileName: `${row.documentNumber}.pdf`, pdf }
	}

	/**
	 * Staff print a document (CRT-3): the vaccination record onto the
	 * pre-printed yellow card, shifted by the issuing Location's card offsets,
	 * or any other type on plain A4. Every print adds one to
	 * `documents.print_count` and is audited as `document.print`, with
	 * `reprint` true from the second print on.
	 *
	 * The permission (`certificates.documents:print`) is checked by the route;
	 * here the document must be in the caller's Scope (its Service Category and
	 * issuing Location), or the caller gets the same 404 as a missing document
	 * and the attempt is audited as denied. Only a valid document prints.
	 *
	 * Called from a plain route, so it throws Nest exceptions, not ORPCError.
	 */
	async printForStaff(
		documentId: number,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<PrintResult> {
		const [row] = await db
			.select({
				id: documents.id,
				documentNumber: documents.documentNumber,
				documentType: documents.documentType,
				status: documents.status,
				verificationToken: documents.verificationToken,
				payload: documents.payload,
				printCount: documents.printCount,
				locationId: documents.issuingLocationId,
				cardOffsetXMm: locations.cardOffsetXMm,
				cardOffsetYMm: locations.cardOffsetYMm,
				serviceCategoryId: services.serviceCategoryId,
			})
			.from(documents)
			.innerJoin(locations, eq(locations.id, documents.issuingLocationId))
			.innerJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.where(eq(documents.id, documentId))
			.limit(1)

		const type = documentTypeFor(row?.documentType)
		const allowed =
			!!row &&
			!!actorId &&
			inScope(scope, { serviceCategoryId: row.serviceCategoryId, locationId: row.locationId })
		if (!row || !type || !allowed) {
			if (actorId && row) {
				await this.auditService.record({
					domain: AUDIT_DOMAIN_CERTIFICATES,
					action: "document.print",
					outcome: "denied",
					actorId,
					targetType: "document",
					targetId: String(documentId),
					reason: "outside_scope",
				})
			}
			throw new NotFoundException("Document not found")
		}
		if (row.status !== "valid") {
			throw new ConflictException(`Only a valid document can be printed; this one is ${row.status}`)
		}

		const verifyUrl = documentVerifyUrl(row.verificationToken)
		const extras: PdfExtras = {
			documentNumber: row.documentNumber,
			status: row.status,
			verifyUrl,
			qrPng: await this.pdfService.qrPng(verifyUrl),
		}
		const payload = readablePayload(row)
		const card = type.card
		const title = `${type.title} ${row.documentNumber}`
		// Rendered before counting, so a failed render is never counted as a print.
		const pdf = card
			? await this.pdfService.render({ title, size: card.size, margin: 0 }, doc =>
					card.draw(doc, payload, extras, {
						xMm: row.cardOffsetXMm,
						yMm: row.cardOffsetYMm,
					})
				)
			: await this.pdfService.render({ title }, doc => type.draw(doc, payload, extras))

		const printCount = await db.transaction(async tx => {
			// One atomic increment, so two prints at once both count. The status
			// condition refuses a document revoked since it was read.
			const [counted] = await tx
				.update(documents)
				.set({ printCount: sql`${documents.printCount} + 1` })
				.where(and(eq(documents.id, row.id), eq(documents.status, "valid")))
				.returning({ printCount: documents.printCount })
			if (!counted) {
				throw new ConflictException("Only a valid document can be printed")
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_CERTIFICATES,
					action: "document.print",
					actorId,
					targetType: "document",
					targetId: String(row.id),
					oldValue: { printCount: counted.printCount - 1 },
					newValue: {
						documentNumber: row.documentNumber,
						documentType: type.type,
						layout: card ? "card" : "a4",
						printCount: counted.printCount,
						reprint: counted.printCount > 1,
						...(card ? { offsetsMm: { x: row.cardOffsetXMm, y: row.cardOffsetYMm } } : {}),
					},
				},
				tx
			)
			return counted.printCount
		})

		return { fileName: `${row.documentNumber}.pdf`, pdf, printCount }
	}

	/**
	 * Public lookup behind a document's QR code (CRT-2, Flow D step 5). No
	 * session and no permission: the 128-bit token is the only key. Returns only
	 * what is needed to recognise the document, with the holder's name masked;
	 * never the payload. An unknown or malformed token gets the same 404.
	 *
	 * Runs inside an oRPC handler, so it throws ORPCError: oRPC turns any other
	 * error into a 500.
	 */
	async verify(token: string, now: Date = new Date()): Promise<DocumentVerification> {
		if (!DOCUMENT_TOKEN_PATTERN.test(token)) throw noRecord()
		const [row] = await this.verificationRows(eq(documents.verificationToken, token), 1)
		if (!row) throw noRecord()
		return this.toVerification(row, now)
	}

	/**
	 * The same lookup for someone without a scanner (CRT-2): the Document
	 * Number plus the code printed under the QR code. The number alone is never
	 * enough, because numbers run in sequence.
	 */
	async verifyByNumber(
		input: ManualVerificationInput,
		now: Date = new Date()
	): Promise<DocumentVerification> {
		if (!VERIFICATION_CODE_PATTERN.test(input.code)) throw noRecord()
		// Unique per document type, so a number can appear once per type at most.
		const rows = await this.verificationRows(eq(documents.documentNumber, input.documentNumber), 5)
		const row = rows.find(candidate => codeMatches(candidate.verificationToken, input.code))
		if (!row) throw noRecord()
		return this.toVerification(row, now)
	}

	/**
	 * MIG-4: the lookup behind a QR code printed by the old system, or an old
	 * verification URL that now lands on QSPS. The resolver reads the legacy id
	 * out of it; only a `legacy` document can match. Any miss is the same 404.
	 */
	async verifyLegacy(
		input: LegacyQrVerificationInput,
		now: Date = new Date()
	): Promise<DocumentVerification> {
		const legacyId = this.legacyQrResolver.resolve(input.content)
		if (!legacyId) throw noRecord()
		const [row] = await this.verificationRows(
			and(eq(documents.source, "legacy"), eq(documents.legacyId, legacyId)) as SQL,
			1
		)
		if (!row) throw noRecord()
		return this.toVerification(row, now)
	}

	/**
	 * MIG-4: manual check of a legacy document, which has no code under its QR
	 * code: the number as printed plus the holder's birth date. The number alone
	 * is never enough. A document imported without a birth date cannot be found
	 * this way, only by its QR code.
	 */
	async verifyLegacyByNumber(
		input: LegacyManualVerificationInput,
		now: Date = new Date()
	): Promise<DocumentVerification> {
		// Unique per document type, so a number can appear once per type at most.
		const rows = await this.verificationRows(
			and(
				eq(documents.source, "legacy"),
				sql`upper(trim(${documents.documentNumber})) = ${input.documentNumber}`
			) as SQL,
			20
		)
		const row = rows.find(
			candidate => holderBirthDateOf(readablePayload(candidate)) === input.birthDate
		)
		if (!row) throw noRecord()
		return this.toVerification(row, now)
	}

	/**
	 * MIG-4 (Flow F step 3): writes one document issued by the legacy system,
	 * inside the import job's transaction, matched on `legacy_id`; one already
	 * imported is left unchanged. It keeps the original number, issue date,
	 * issuing Location and status, has no Booking Item and no issuing officer,
	 * and gets a new Verification Token. The payload holds only the holder's
	 * name and birth date (sealed for a CRT-7 type). No PDF is drawn and no
	 * Notification is sent. Never updates a `qsps` document.
	 */
	async importLegacy(
		tx: Transaction,
		input: LegacyDocumentInput,
		actorId: string | null
	): Promise<LegacyImportOutcome> {
		const [existing] = await tx
			.select({ id: documents.id })
			.from(documents)
			.where(eq(documents.legacyId, input.legacyId))
			.limit(1)
		if (existing) return { outcome: "skipped", targetId: String(existing.id) }

		const type = documentTypeFor(input.documentType)
		if (!type) {
			throw new ORPCError("CONFLICT", {
				message: `Unknown document_type "${input.documentType}"`,
			})
		}
		const payload: Record<string, unknown> = {
			holder: { name: input.holderName, birthDate: input.holderBirthDate },
			legacy: true,
		}

		const [row] = await tx
			.insert(documents)
			.values({
				bookingItemId: null,
				documentType: type.type,
				documentNumber: input.documentNumber,
				verificationToken: newVerificationToken(),
				issuingLocationId: input.locationId,
				issuedBy: null,
				issuedAt: input.issuedAt,
				validUntil: input.validUntil,
				status: input.status,
				source: "legacy",
				payload: storedPayload(type, input.documentNumber, payload),
				statusReason: input.status === "revoked" ? "Revoked in the legacy system" : null,
				legacyId: input.legacyId,
				createdAt: input.issuedAt,
				updatedAt: input.issuedAt,
			})
			.onConflictDoNothing()
			.returning({ id: documents.id })
		if (!row) {
			throw new ORPCError("CONFLICT", {
				message: `Document number ${input.documentNumber} is already used for this document type`,
			})
		}

		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_CERTIFICATES,
				action: "document.import",
				actorId,
				targetType: "document",
				targetId: String(row.id),
				oldValue: null,
				// No holder name or birth date: the audit keeps only what identifies the document.
				newValue: {
					legacyId: input.legacyId,
					documentType: type.type,
					documentNumber: input.documentNumber,
					issuingLocationId: input.locationId,
					status: input.status,
					source: "legacy",
				},
			},
			tx
		)
		return { outcome: "imported", targetId: String(row.id) }
	}

	private verificationRows(where: SQL, limit: number) {
		return db
			.select({
				documentType: documents.documentType,
				documentNumber: documents.documentNumber,
				verificationToken: documents.verificationToken,
				status: documents.status,
				issuedAt: documents.issuedAt,
				updatedAt: documents.updatedAt,
				validUntil: documents.validUntil,
				payload: documents.payload,
				issuingLocation: locations.name,
			})
			.from(documents)
			.innerJoin(locations, eq(locations.id, documents.issuingLocationId))
			.where(where)
			.limit(limit)
	}

	private toVerification(
		row: {
			documentType: string
			documentNumber: string
			status: "valid" | "revoked" | "superseded"
			issuedAt: Date
			updatedAt: Date
			validUntil?: string | null
			payload: Record<string, unknown>
			issuingLocation: string
		},
		now: Date
	): DocumentVerification {
		const type = documentTypeFor(row.documentType)
		// Every document has a QSPS type; legacy imports are refused one QSPS does not know (MIG-4).
		if (!type) throw noRecord()
		const validUntil = row.validUntil ?? null
		const outcome = row.payload.analysisOutcome
		return {
			documentType: type.type as DocumentVerification["documentType"],
			documentTitle: type.title,
			documentNumber: row.documentNumber,
			holderName: maskName(holderNameOf(readablePayload(row))),
			issuingLocation: row.issuingLocation,
			issuedAt: row.issuedAt,
			// Revoked and superseded stay as they are; only a valid document can expire (CRT-5).
			status: row.status === "valid" && hasExpired(validUntil, now) ? "expired" : row.status,
			validUntil,
			// Revoking or superseding is the last change to a document row.
			// A document imported as already revoked (MIG-4) was never changed in QSPS:
			// its row still has the issue time, and no change date is shown.
			statusChangedAt:
				row.status === "valid" || row.updatedAt.getTime() === row.issuedAt.getTime()
					? null
					: row.updatedAt,
			...(row.documentType === WATER_ANALYSIS_DOCUMENT_TYPE &&
			(outcome === "pass" || outcome === "fail")
				? { analysisOutcome: outcome }
				: {}),
		}
	}

	/**
	 * Revoke a document (CRT-8): it stays in the database with `status =
	 * revoked`, so public verification shows that at once. Only a valid
	 * document is revoked. The reason is kept on the row and in the audit, and
	 * the client is notified when the document belongs to a Booking.
	 */
	async revoke(
		documentId: number,
		reason: string,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<DocumentSummary> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to revoke documents" })
		}
		const found = await this.documentInScope(documentId, actorId, scope, "document.revoke")
		const now = new Date()

		await db.transaction(async tx => {
			await this.lockValid(tx, found.id, "revoked")
			await tx
				.update(documents)
				.set({ status: "revoked", statusReason: reason, statusChangedBy: actorId, updatedAt: now })
				.where(eq(documents.id, found.id))

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_CERTIFICATES,
					action: "document.revoke",
					actorId,
					targetType: "document",
					targetId: String(found.id),
					oldValue: { status: "valid", documentNumber: found.documentNumber },
					newValue: { status: "revoked", documentNumber: found.documentNumber, reason },
				},
				tx
			)

			const bookingId = await this.bookingIdOf(tx, found.bookingItemId)
			if (bookingId !== null) {
				await NotificationService.enqueue(
					tx,
					bookingId,
					"document_revoked",
					`document:${found.id}:revoked`
				)
			}
		})
		return this.summaryOf(found.id)
	}

	/**
	 * Reissue a corrected document (CRT-8). In one transaction: the old row
	 * becomes `superseded` first (only one valid document per Booking Item),
	 * a new row is created for the same item and issuing Location with the next
	 * number in the same series and a new token, and the old row points to it.
	 * The holder details are read again from the profile; staff re-enter the
	 * type's details. Returns the new document.
	 */
	async reissue(
		input: ReissueDocumentInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<DocumentSummary> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to reissue documents" })
		}
		const found = await this.documentInScope(input.documentId, actorId, scope, "document.reissue")
		const bookingItemId = found.bookingItemId
		if (found.source !== "qsps" || bookingItemId === null) {
			// MIG-4: QSPS holds no Booking or printed details to rebuild a legacy document from.
			throw new ORPCError("CONFLICT", {
				message: "A legacy document can be revoked, but not reissued",
			})
		}
		const now = new Date()

		const replacementId = await db.transaction(async tx => {
			await this.lockValid(tx, found.id, "reissued")

			const [context] = await tx
				.select({
					serviceDocumentType: services.documentType,
					serviceName: services.name,
					locationCode: locations.code,
					locationName: locations.name,
					bookingId: bookingItems.bookingId,
					holderName: users.name,
					holderBirthDate: users.birthDate,
					holderGender: users.gender,
					holderNationality: users.nationality,
				})
				.from(bookingItems)
				.innerJoin(services, eq(services.id, bookingItems.serviceId))
				.innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
				.innerJoin(users, eq(users.id, bookings.clientId))
				.innerJoin(locations, eq(locations.id, found.issuingLocationId))
				.where(eq(bookingItems.id, bookingItemId))
				.limit(1)
			if (!context) {
				throw new ORPCError("NOT_FOUND", { message: "Document not found" })
			}
			const issueContext = {
				holder: {
					name: context.holderName,
					birthDate: context.holderBirthDate,
					gender: context.holderGender,
					nationality: context.holderNationality,
				},
				serviceName: context.serviceName,
				locationName: context.locationName,
				issuedAt: now,
			}

			// The replacement is the same type as the document it corrects.
			let type: RenderableDocumentType
			let payload: Record<string, unknown>
			let validUntil: string | null
			if (found.documentType === medicalExemption.type) {
				if (!input.exemption) {
					throw new ORPCError("BAD_REQUEST", {
						message: "Enter the corrected exemption details",
					})
				}
				type = medicalExemption
				payload = medicalExemption.buildPayload(issueContext, input.exemption)
				validUntil = medicalExemption.validUntil(input.exemption)
			} else {
				// CRT-5: the reissue request carries only vaccination details, so a Sanitary
				// Permit or Ship Sanitation Certificate cannot be reissued yet.
				const serviceType = serviceDocumentTypeFor(context.serviceDocumentType)
				if (
					!serviceType ||
					serviceType.type !== found.documentType ||
					found.documentType !== icvRecord.type
				) {
					throw new ORPCError("CONFLICT", {
						message: "This document type cannot be reissued by QSPS",
					})
				}
				if (!input.details) {
					throw new ORPCError("BAD_REQUEST", {
						message: "Enter the corrected vaccination details",
					})
				}
				type = icvRecord
				payload = icvRecord.buildPayload(issueContext, input.details)
				validUntil = icvRecord.validUntil(input.details)
			}

			// Superseded first: the partial unique index allows one valid document per item.
			await tx
				.update(documents)
				.set({
					status: "superseded",
					statusReason: input.reason,
					statusChangedBy: actorId,
					updatedAt: now,
				})
				.where(eq(documents.id, found.id))

			const sequence = await this.nextNumber(tx, type.type, found.issuingLocationId, now)
			const documentNumber = formatDocumentNumber(
				type.numberPrefix,
				context.locationCode,
				now,
				sequence
			)
			const [created] = await tx
				.insert(documents)
				.values({
					bookingItemId,
					documentType: type.type,
					documentNumber,
					verificationToken: newVerificationToken(),
					issuingLocationId: found.issuingLocationId,
					issuedBy: actorId,
					issuedAt: now,
					validUntil,
					status: "valid",
					source: "qsps",
					payload: storedPayload(type, documentNumber, payload),
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: documents.id })
			if (!created) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The document could not be saved" })
			}

			await tx.update(documents).set({ supersededBy: created.id }).where(eq(documents.id, found.id))

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_CERTIFICATES,
					action: "document.reissue",
					actorId,
					targetType: "document",
					targetId: String(found.id),
					oldValue: { status: "valid", documentNumber: found.documentNumber },
					// The payload holds personal data; the audit keeps only what identifies the documents.
					newValue: {
						status: "superseded",
						reason: input.reason,
						supersededBy: created.id,
						newDocumentNumber: documentNumber,
						documentType: type.type,
					},
				},
				tx
			)

			await NotificationService.enqueue(
				tx,
				context.bookingId,
				"document_reissued",
				`document:${found.id}:reissued`
			)
			return created.id
		})
		return this.summaryOf(replacementId)
	}

	/**
	 * CRT-8: find a document for revoke or reissue and check the caller's Scope
	 * (the issuing Location, and the Service Category when it has a Booking
	 * Item). A missing document and one outside Scope get the same 404; an
	 * attempt on one that exists is audited as denied.
	 */
	private async documentInScope(
		documentId: number,
		actorId: string,
		scope: ResolvedScope,
		action: "document.revoke" | "document.reissue"
	) {
		const [row] = await db
			.select({
				id: documents.id,
				bookingItemId: documents.bookingItemId,
				documentType: documents.documentType,
				documentNumber: documents.documentNumber,
				source: documents.source,
				issuingLocationId: documents.issuingLocationId,
				serviceCategoryId: services.serviceCategoryId,
			})
			.from(documents)
			.leftJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.leftJoin(services, eq(services.id, bookingItems.serviceId))
			.where(eq(documents.id, documentId))
			.limit(1)

		const allowed =
			!!row &&
			inScope(scope, {
				locationId: row.issuingLocationId,
				...(row.serviceCategoryId === null ? {} : { serviceCategoryId: row.serviceCategoryId }),
			})
		if (!row || !allowed) {
			if (row) {
				await this.auditService.record({
					domain: AUDIT_DOMAIN_CERTIFICATES,
					action,
					outcome: "denied",
					actorId,
					targetType: "document",
					targetId: String(documentId),
					reason: "outside_scope",
				})
			}
			throw new ORPCError("NOT_FOUND", { message: "Document not found" })
		}
		return row
	}

	/** Lock the row and refuse anything that is no longer valid (revoked or superseded meanwhile). */
	private async lockValid(
		tx: Transaction,
		documentId: number,
		verb: "revoked" | "reissued"
	): Promise<void> {
		const [locked] = await tx
			.select({ status: documents.status })
			.from(documents)
			.where(eq(documents.id, documentId))
			.for("update")
		if (!locked) {
			throw new ORPCError("NOT_FOUND", { message: "Document not found" })
		}
		if (locked.status !== "valid") {
			throw new ORPCError("CONFLICT", {
				message: `Only a valid document can be ${verb}; this one is ${locked.status}`,
			})
		}
	}

	/** The Booking a document belongs to, for the notification; null for legacy imports. */
	private async bookingIdOf(tx: Transaction, bookingItemId: number | null): Promise<number | null> {
		if (bookingItemId === null) return null
		const [row] = await tx
			.select({ bookingId: bookingItems.bookingId })
			.from(bookingItems)
			.where(eq(bookingItems.id, bookingItemId))
			.limit(1)
		return row?.bookingId ?? null
	}

	/** One document as staff see it after a revoke or reissue (CRT-8). */
	private async summaryOf(documentId: number): Promise<DocumentSummary> {
		const [row] = await db
			.select({
				id: documents.id,
				documentType: documents.documentType,
				documentNumber: documents.documentNumber,
				status: documents.status,
				issuedAt: documents.issuedAt,
				validUntil: documents.validUntil,
				serviceName: services.name,
				locationName: locations.name,
				referenceNumber: bookings.referenceNumber,
			})
			.from(documents)
			.innerJoin(locations, eq(locations.id, documents.issuingLocationId))
			.leftJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.leftJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.leftJoin(services, eq(services.id, bookingItems.serviceId))
			.where(eq(documents.id, documentId))
			.limit(1)
		if (!row) {
			throw new ORPCError("NOT_FOUND", { message: "Document not found" })
		}
		return {
			...row,
			documentType: row.documentType as DocumentSummary["documentType"],
			// Legacy imports (MIG-4) have no Booking.
			serviceName: row.serviceName ?? documentTypeFor(row.documentType)?.title ?? row.documentType,
			referenceNumber: row.referenceNumber ?? "",
		}
	}

	/** The item's valid document, if it has one. */
	private async validDocumentFor(
		tx: Transaction,
		bookingItemId: number
	): Promise<DocumentSummary | null> {
		const [row] = await tx
			.select({
				id: documents.id,
				documentType: documents.documentType,
				documentNumber: documents.documentNumber,
				status: documents.status,
				issuedAt: documents.issuedAt,
				validUntil: documents.validUntil,
				serviceName: services.name,
				locationName: locations.name,
				referenceNumber: bookings.referenceNumber,
			})
			.from(documents)
			.innerJoin(bookingItems, eq(bookingItems.id, documents.bookingItemId))
			.innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, documents.issuingLocationId))
			.where(and(eq(documents.bookingItemId, bookingItemId), eq(documents.status, "valid")))
			.limit(1)
		return row
			? { ...row, documentType: row.documentType as DocumentSummary["documentType"] }
			: null
	}

	/**
	 * Take the next number for a document type at a Location. The row is
	 * created on first use, then locked, so two officers issuing at the same
	 * moment get different numbers.
	 */
	private async nextNumber(
		tx: Transaction,
		documentType: string,
		locationId: number,
		now: Date
	): Promise<number> {
		await tx
			.insert(documentSequences)
			.values({ documentType, locationId, nextNumber: 1, createdAt: now, updatedAt: now })
			.onConflictDoNothing({
				target: [documentSequences.documentType, documentSequences.locationId],
			})

		const [row] = await tx
			.select({ id: documentSequences.id, nextNumber: documentSequences.nextNumber })
			.from(documentSequences)
			.where(
				and(
					eq(documentSequences.documentType, documentType),
					eq(documentSequences.locationId, locationId)
				)
			)
			.for("update")
		if (!row) {
			throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "No document number is available" })
		}

		await tx
			.update(documentSequences)
			.set({ nextNumber: sql`${documentSequences.nextNumber} + 1`, updatedAt: now })
			.where(eq(documentSequences.id, row.id))
		return row.nextNumber
	}

	/** The staff user's Location from `user_scopes` (same rule as processing, until ADM-2). */
	private async staffLocationId(staffId: string): Promise<number | null> {
		const [row] = await db
			.select({ locationId: userScopes.locationId })
			.from(userScopes)
			.where(and(eq(userScopes.userId, staffId), sql`${userScopes.locationId} is not null`))
			.orderBy(userScopes.id)
			.limit(1)
		return row?.locationId ?? null
	}
}
