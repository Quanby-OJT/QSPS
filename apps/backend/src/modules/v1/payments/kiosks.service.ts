import { Injectable, NotFoundException } from "@nestjs/common"
import { createHash, randomBytes } from "node:crypto"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, isNull } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type {
	KioskBooking,
	KioskBookingProof,
	KioskCheckout,
	KioskDevice,
	KioskDeviceList,
	KioskDeviceRow,
	KioskPayInput,
	KioskPaymentStatus,
	KioskPaymentStatusInput,
	RegisteredKiosk,
	RegisterKioskInput,
} from "@repo/contracts"
import {
	bookingItems,
	bookings,
	kioskDevices,
	locations,
	payments,
	scheduleSlots,
	services,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"
import { maskName } from "@/modules/v1/certificates/mask-name"

import { PaymentChannelService } from "./payment-channels.service"
import { PaymentService } from "./payments.service"
import { ReceiptService, type RenderedReceipt } from "./receipts.service"

const AUDIT_DOMAIN_PAYMENTS = "payments"

/** The same answer for every failed lookup, so the kiosk cannot be used to probe bookings. */
const NO_MATCH = "No unpaid booking matches that Reference Number and birth date."
const NOT_A_KIOSK = "This device is not registered as a kiosk."

/** A new device token: 32 random bytes, base64url (43 characters). */
export function newKioskToken(): string {
	return randomBytes(32).toString("base64url")
}

/** Only this is stored: a copy of the table cannot be used as a kiosk. */
export function hashKioskToken(token: string): string {
	return createHash("sha256").update(token).digest("hex")
}

interface ActiveKiosk {
	id: number
	name: string
	locationId: number
	locationName: string
}

interface ProvenBooking {
	id: number
	clientId: string
	clientName: string
	referenceNumber: string
	status: string
	totalCentavos: number
}

/**
 * Self-service payment kiosks (PAY-9, TOR VIII.1).
 *
 * A kiosk is a browser that staff registered: it holds a random device token
 * instead of a user session, and only the token's hash is stored. Every
 * kiosk call carries the token; a missing, unknown or revoked one is refused
 * (401) and the attempt audited.
 *
 * The token alone opens nothing. Each call about a Booking also carries its
 * Reference Number and the client's birth date, and the kiosk then acts for
 * that Booking's owner for that Booking's payment only: the same checkout
 * (`PaymentChannelService.checkoutChannels`), the same `PaymentService.create`
 * and the same signed-notification confirmation as online payment
 * (`payments.own:create` semantics). A lookup finds only a `pending_payment`
 * Booking; every failure answers the same 404 and is audited. Cash is paid at
 * the cashier: the onsite channel is never offered here.
 */
@Injectable()
export class KioskService {
	constructor(
		private readonly auditService: AuditService,
		private readonly paymentService: PaymentService,
		private readonly channelService: PaymentChannelService,
		private readonly receiptService: ReceiptService
	) {}

	/** The kiosk screen asking who it is (AC: an unregistered device is refused). */
	async device(deviceToken: string, now: Date = new Date()): Promise<KioskDevice> {
		const kiosk = await this.authenticate(deviceToken, now)
		return { id: kiosk.id, name: kiosk.name, locationName: kiosk.locationName }
	}

	/** Reference Number plus birth date: the unpaid Booking, its items and each channel's total. */
	async lookup(proof: KioskBookingProof, now: Date = new Date()): Promise<KioskBooking> {
		const kiosk = await this.authenticate(proof.deviceToken, now)
		const booking = await this.prove(kiosk, proof, { unpaidOnly: true })

		const items = await db
			.select({
				serviceName: services.name,
				locationName: locations.name,
				startsAt: scheduleSlots.startsAt,
				feeCentavos: bookingItems.feeCentavos,
			})
			.from(bookingItems)
			.innerJoin(services, eq(services.id, bookingItems.serviceId))
			.innerJoin(locations, eq(locations.id, bookingItems.locationId))
			.innerJoin(scheduleSlots, eq(scheduleSlots.id, bookingItems.scheduleSlotId))
			.where(eq(bookingItems.bookingId, booking.id))
			.orderBy(asc(scheduleSlots.startsAt), asc(bookingItems.id))
		// The same figures online checkout shows, for the Booking's owner.
		const checkout = await this.channelService.checkoutChannels(booking.id, booking.clientId)

		return {
			bookingId: booking.id,
			referenceNumber: booking.referenceNumber,
			clientName: maskName(booking.clientName),
			items,
			subtotalCentavos: checkout.subtotalCentavos,
			channels: checkout.channels,
		}
	}

	/** Start an e-wallet or card payment for the Booking's owner, returning to the kiosk. */
	async pay(input: KioskPayInput, now: Date = new Date()): Promise<KioskCheckout> {
		const kiosk = await this.authenticate(input.deviceToken, now)
		const booking = await this.prove(kiosk, input, { unpaidOnly: true })
		const checkout = await this.paymentService.create(
			{ bookingId: booking.id, channelCode: input.channelCode },
			booking.clientId,
			now,
			{
				kioskDeviceId: kiosk.id,
				returnUrl: paymentId => `${env.APP_WEB_URL}/kiosk/return?paymentId=${paymentId}`,
			}
		)
		return {
			paymentId: checkout.paymentId,
			amountCentavos: checkout.amountCentavos,
			checkoutUrl: checkout.checkoutUrl,
		}
	}

	/** The kiosk's return screen polls this until the notification has been processed. */
	async status(
		input: KioskPaymentStatusInput,
		now: Date = new Date()
	): Promise<KioskPaymentStatus> {
		const kiosk = await this.authenticate(input.deviceToken, now)
		const booking = await this.prove(kiosk, input, { unpaidOnly: false })
		const status = await this.paymentService.getStatus(input.paymentId, booking.clientId)
		if (status.bookingId !== booking.id) {
			throw new ORPCError("NOT_FOUND", { message: "Payment not found" })
		}
		return {
			paymentId: status.paymentId,
			referenceNumber: status.referenceNumber,
			status: status.status,
			bookingStatus: status.bookingStatus,
			amountCentavos: status.amountCentavos,
			receiptNumber: status.receiptNumber,
			transactionNumber: status.transactionNumber,
			isSimulated: status.isSimulated,
		}
	}

	/** The e-Receipt PDF to print at the kiosk, for a Payment of the proven Booking. */
	async receipt(input: KioskPaymentStatusInput, now: Date = new Date()): Promise<RenderedReceipt> {
		const kiosk = await this.authenticate(input.deviceToken, now)
		const booking = await this.prove(kiosk, input, { unpaidOnly: false })
		const [payment] = await db
			.select({ bookingId: payments.bookingId })
			.from(payments)
			.where(eq(payments.id, input.paymentId))
			.limit(1)
		if (payment?.bookingId !== booking.id) {
			throw new NotFoundException("Receipt not found")
		}
		return this.receiptService.renderForOwner(input.paymentId, booking.clientId)
	}

	async list(): Promise<KioskDeviceList> {
		return { kiosks: await this.rows() }
	}

	/** Register a kiosk at a Location. The token is returned once and never stored. */
	async register(
		input: RegisterKioskInput,
		actorId: string | null,
		now: Date = new Date()
	): Promise<RegisteredKiosk> {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to register a kiosk" })
		const [location] = await db
			.select({ id: locations.id, isActive: locations.isActive })
			.from(locations)
			.where(eq(locations.id, input.locationId))
			.limit(1)
		if (!location?.isActive) {
			throw new ORPCError("BAD_REQUEST", { message: "Choose an active Location" })
		}

		const deviceToken = newKioskToken()
		const id = await db.transaction(async tx => {
			const [row] = await tx
				.insert(kioskDevices)
				.values({
					name: input.name,
					locationId: input.locationId,
					tokenHash: hashKioskToken(deviceToken),
					registeredBy: actorId,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: kioskDevices.id })
			if (!row) throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The kiosk was not saved" })
			// Never the token or its hash: either would let someone act as the kiosk.
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_PAYMENTS,
					action: "kiosk.register",
					actorId,
					targetType: "kiosk_device",
					targetId: String(row.id),
					oldValue: null,
					newValue: { id: row.id, name: input.name, locationId: input.locationId },
				},
				tx
			)
			return row.id
		})
		const [kiosk] = await this.rows(id)
		if (!kiosk) throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The kiosk was not saved" })
		return { kiosk, deviceToken }
	}

	/** Revoke a kiosk: refused from its next request. */
	async revoke(
		id: number,
		actorId: string | null,
		now: Date = new Date()
	): Promise<KioskDeviceRow> {
		if (!actorId) throw new ORPCError("UNAUTHORIZED", { message: "Sign in to revoke a kiosk" })
		await db.transaction(async tx => {
			const [kiosk] = await tx
				.select({ id: kioskDevices.id, revokedAt: kioskDevices.revokedAt })
				.from(kioskDevices)
				.where(eq(kioskDevices.id, id))
				.for("update")
			if (!kiosk) throw new ORPCError("NOT_FOUND", { message: "Kiosk not found" })
			if (kiosk.revokedAt)
				throw new ORPCError("CONFLICT", { message: "This kiosk is already revoked" })
			await tx
				.update(kioskDevices)
				.set({ revokedAt: now, revokedBy: actorId, updatedAt: now })
				.where(eq(kioskDevices.id, id))
			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_PAYMENTS,
					action: "kiosk.revoke",
					actorId,
					targetType: "kiosk_device",
					targetId: String(id),
					oldValue: { revokedAt: null },
					newValue: { revokedAt: now.toISOString() },
				},
				tx
			)
		})
		const [row] = await this.rows(id)
		if (!row) throw new ORPCError("NOT_FOUND", { message: "Kiosk not found" })
		return row
	}

	/**
	 * The active kiosk behind a device token. Unknown and revoked tokens get
	 * the same 401, and the attempt is audited without the token.
	 */
	private async authenticate(deviceToken: string, now: Date): Promise<ActiveKiosk> {
		const [kiosk] = await db
			.select({
				id: kioskDevices.id,
				name: kioskDevices.name,
				locationId: kioskDevices.locationId,
				locationName: locations.name,
				revokedAt: kioskDevices.revokedAt,
			})
			.from(kioskDevices)
			.innerJoin(locations, eq(locations.id, kioskDevices.locationId))
			.where(eq(kioskDevices.tokenHash, hashKioskToken(deviceToken)))
			.limit(1)
		if (!kiosk || kiosk.revokedAt) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_PAYMENTS,
				action: "kiosk.access",
				outcome: "denied",
				actorId: null,
				targetType: "kiosk_device",
				targetId: kiosk ? String(kiosk.id) : "unknown",
				reason: kiosk ? "revoked" : "not_registered",
			})
			throw new ORPCError("UNAUTHORIZED", { message: NOT_A_KIOSK })
		}
		await db
			.update(kioskDevices)
			.set({ lastSeenAt: now })
			.where(and(eq(kioskDevices.id, kiosk.id), isNull(kioskDevices.revokedAt)))
		return {
			id: kiosk.id,
			name: kiosk.name,
			locationId: kiosk.locationId,
			locationName: kiosk.locationName,
		}
	}

	/**
	 * The Booking behind a Reference Number, when the birth date matches its
	 * owner's. With `unpaidOnly`, only a `pending_payment` Booking. Every
	 * failure gives the same 404 and is audited, with the reason, against the
	 * kiosk; the birth date itself is never logged.
	 */
	private async prove(
		kiosk: ActiveKiosk,
		proof: KioskBookingProof,
		options: { unpaidOnly: boolean }
	): Promise<ProvenBooking> {
		const [row] = await db
			.select({
				id: bookings.id,
				clientId: bookings.clientId,
				clientName: users.name,
				birthDate: users.birthDate,
				referenceNumber: bookings.referenceNumber,
				status: bookings.status,
				totalCentavos: bookings.totalCentavos,
			})
			.from(bookings)
			.innerJoin(users, eq(users.id, bookings.clientId))
			.where(eq(bookings.referenceNumber, proof.referenceNumber))
			.limit(1)

		const reason = !row
			? "not_found"
			: row.birthDate === null || row.birthDate !== proof.birthDate
				? "birth_date_mismatch"
				: options.unpaidOnly && row.status !== "pending_payment"
					? "not_unpaid"
					: null
		if (!row || reason) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_PAYMENTS,
				action: "kiosk.lookup",
				outcome: "denied",
				actorId: null,
				targetType: "booking",
				targetId: row ? String(row.id) : "unknown",
				reason: `${reason ?? "not_found"}; kiosk ${kiosk.id}`,
			})
			throw new ORPCError("NOT_FOUND", { message: NO_MATCH })
		}
		return row
	}

	private async rows(id?: number): Promise<KioskDeviceRow[]> {
		const registrar = alias(users, "kiosk_registrar")
		return db
			.select({
				id: kioskDevices.id,
				name: kioskDevices.name,
				locationId: kioskDevices.locationId,
				locationName: locations.name,
				registeredByName: registrar.name,
				createdAt: kioskDevices.createdAt,
				lastSeenAt: kioskDevices.lastSeenAt,
				revokedAt: kioskDevices.revokedAt,
			})
			.from(kioskDevices)
			.innerJoin(locations, eq(locations.id, kioskDevices.locationId))
			.innerJoin(registrar, eq(registrar.id, kioskDevices.registeredBy))
			.where(id === undefined ? undefined : eq(kioskDevices.id, id))
			.orderBy(desc(kioskDevices.createdAt), desc(kioskDevices.id))
	}
}
