import { Injectable, type OnModuleInit } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, eq } from "drizzle-orm"

import type {
	CheckoutChannels,
	PaymentChannel,
	PaymentChannelSettings,
	UpdatePaymentChannelInput,
} from "@repo/contracts"
import { bookings, paymentChannels } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import {
	ChangeApprovalService,
	type ChangeTransaction,
} from "@/common/change-approval/change-approval.service"
import { db } from "@/common/database/database.client"

import { chargeFor } from "./convenience-fee"
import type { PaymentProvider } from "./providers/payment-provider"
import { PaymentProviderRegistry } from "./providers/provider-registry"

const AUDIT_DOMAIN_PAYMENTS = "payments"

type ChannelRow = typeof paymentChannels.$inferSelect

/** A saved channel, or the live one with the id of the change waiting for approval (ADM-10). */
export type PaymentChannelSaveResult = PaymentChannel & { pendingChangeRequestId: number | null }

/**
 * ADM-10: the channel settings a change request stored. They passed the
 * contract's checks when requested; this only confirms the shape survived.
 */
function storedChannelInput(payload: Record<string, unknown>): UpdatePaymentChannelInput {
	const { code, name, providerCode, convenienceFeeCentavos, convenienceFeeBps, isEnabled } = payload
	const count = (value: unknown) =>
		typeof value === "number" && Number.isInteger(value) && value >= 0
	if (
		typeof code !== "string" ||
		typeof name !== "string" ||
		(providerCode !== null && typeof providerCode !== "string") ||
		!count(convenienceFeeCentavos) ||
		!count(convenienceFeeBps) ||
		typeof isEnabled !== "boolean" ||
		(isEnabled && providerCode === null)
	) {
		throw new Error("A payment channel change request holds no valid channel settings")
	}
	return {
		code,
		name,
		providerCode,
		convenienceFeeCentavos: convenienceFeeCentavos as number,
		convenienceFeeBps: convenienceFeeBps as number,
		isEnabled,
	}
}

/** The settings a change can set, as a change request stores them. */
function requestedValues(input: UpdatePaymentChannelInput) {
	return {
		name: input.name,
		providerCode: input.providerCode,
		convenienceFeeCentavos: input.convenienceFeeCentavos,
		convenienceFeeBps: input.convenienceFeeBps,
		isEnabled: input.isEnabled,
	}
}

/** A channel a client can pay with right now, and the provider that serves it. */
export interface UsableChannel {
	channel: ChannelRow
	provider: PaymentProvider
}

function toPaymentChannel(row: ChannelRow, isSimulated = false): PaymentChannel {
	return {
		code: row.code,
		name: row.name,
		providerCode: row.providerCode,
		convenienceFeeCentavos: row.convenienceFeeCentavos,
		convenienceFeeBps: row.convenienceFeeBps,
		isEnabled: row.isEnabled,
		isSimulated,
	}
}

/** The settings audited on every change, as old and new values. No personal data. */
function auditedValues(row: ChannelRow) {
	return {
		name: row.name,
		providerCode: row.providerCode,
		convenienceFeeCentavos: row.convenienceFeeCentavos,
		convenienceFeeBps: row.convenienceFeeBps,
		isEnabled: row.isEnabled,
	}
}

/**
 * Payment channels (PAY-5): which channels are on, which provider serves
 * each, and what convenience fee each charges. Routing is read from the
 * database on every payment, so changing a channel's provider takes effect
 * on the next payment with no deployment (PRD decision B2).
 */
@Injectable()
export class PaymentChannelService implements OnModuleInit {
	constructor(
		private readonly auditService: AuditService,
		private readonly providers: PaymentProviderRegistry,
		private readonly changeApproval: ChangeApprovalService
	) {}

	/** ADM-10: an approved channel change goes through the same checks and audit as a direct one. */
	onModuleInit(): void {
		this.changeApproval.register("payment_channel", async (payload, tx, approverId) => {
			const input = storedChannelInput(payload)
			this.requireProvider(input)
			await this.write(tx, input, approverId)
		})
	}

	/** Every channel, for the settings screen, plus the providers it may pick. */
	async listForSettings(): Promise<PaymentChannelSettings> {
		const rows = await db.select().from(paymentChannels).orderBy(asc(paymentChannels.name))
		const providerCodes = this.providers.onlineCodes()
		return {
			channels: rows.map(row => this.toChannel(row)),
			providerCodes,
			simulatedProviderCodes: providerCodes.filter(code => this.providers.isSimulated(code)),
		}
	}

	/**
	 * Change one channel. Applies to new Payments only: each Payment already
	 * stores the fee it was charged. Audited with old and new values.
	 */
	async update(
		input: UpdatePaymentChannelInput,
		actorId: string | null
	): Promise<PaymentChannelSaveResult> {
		this.requireProvider(input)

		// ADM-10: channel settings and convenience fees are a major change, held
		// for approval while that is on; the live channel stays as it was.
		const [current] = await db
			.select()
			.from(paymentChannels)
			.where(eq(paymentChannels.code, input.code))
			.limit(1)
		if (!current) {
			throw new ORPCError("NOT_FOUND", { message: `Payment channel "${input.code}" was not found` })
		}
		const requested = requestedValues(input)
		const changed = (Object.keys(requested) as (keyof typeof requested)[]).some(
			field => requested[field] !== current[field]
		)
		if (changed) {
			const pendingChangeRequestId = await this.changeApproval.submit(
				"payment_channel",
				{
					targetId: current.code,
					targetLabel: current.name,
					payload: { code: input.code, ...requested },
					oldValue: auditedValues(current),
					newValue: requested,
				},
				actorId
			)
			if (pendingChangeRequestId !== null) {
				return { ...this.toChannel(current), pendingChangeRequestId }
			}
		}

		const saved = await db.transaction(tx => this.write(tx, input, actorId))
		return { ...saved, pendingChangeRequestId: null }
	}

	private requireProvider(input: UpdatePaymentChannelInput): void {
		if (input.providerCode !== null && !this.providers.findOnline(input.providerCode)) {
			throw new ORPCError("BAD_REQUEST", {
				message: `No payment provider "${input.providerCode}" is available in this deployment`,
			})
		}
	}

	/** Write one channel's settings and audit the old and new values, inside `tx`. */
	private async write(
		tx: ChangeTransaction,
		input: UpdatePaymentChannelInput,
		actorId: string | null
	): Promise<PaymentChannel> {
		const [current] = await tx
			.select()
			.from(paymentChannels)
			.where(eq(paymentChannels.code, input.code))
			.for("update")
		if (!current) {
			throw new ORPCError("NOT_FOUND", { message: `Payment channel "${input.code}" was not found` })
		}

		const [updated] = await tx
			.update(paymentChannels)
			.set({
				name: input.name,
				providerCode: input.providerCode,
				convenienceFeeCentavos: input.convenienceFeeCentavos,
				convenienceFeeBps: input.convenienceFeeBps,
				isEnabled: input.isEnabled,
				updatedAt: new Date(),
			})
			.where(eq(paymentChannels.code, input.code))
			.returning()
		if (!updated) {
			throw new ORPCError("INTERNAL_SERVER_ERROR", {
				message: "Payment channel could not be updated",
			})
		}

		const feeChanged =
			updated.convenienceFeeCentavos !== current.convenienceFeeCentavos ||
			updated.convenienceFeeBps !== current.convenienceFeeBps
		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_PAYMENTS,
				action: feeChanged ? "payment_channel.fee.update" : "payment_channel.update",
				actorId,
				targetType: "payment_channel",
				targetId: updated.code,
				oldValue: auditedValues(current),
				newValue: auditedValues(updated),
			},
			tx
		)

		return this.toChannel(updated)
	}

	/** RON-290: a channel is Demo when a simulator serves it. */
	private toChannel(row: ChannelRow): PaymentChannel {
		return toPaymentChannel(row, this.providers.isSimulated(row.providerCode))
	}

	/**
	 * The channel a client asked to pay with, if it is enabled and its provider
	 * exists in this deployment. Otherwise undefined: not offered, not usable.
	 */
	async findUsable(code: string): Promise<UsableChannel | undefined> {
		const [channel] = await db
			.select()
			.from(paymentChannels)
			.where(and(eq(paymentChannels.code, code), eq(paymentChannels.isEnabled, true)))
			.limit(1)
		const provider = channel?.providerCode
			? this.providers.findOnline(channel.providerCode)
			: undefined
		return channel && provider ? { channel, provider } : undefined
	}

	/**
	 * What checkout shows for one booking: its Service fees, then each usable
	 * channel with its convenience fee and total, worked out by `chargeFor`,
	 * the same function `PaymentService.create` charges with. Only the
	 * booking's owner may ask; anyone else gets a 404 and the denial is audited.
	 */
	async checkoutChannels(bookingId: number, actorId: string | null): Promise<CheckoutChannels> {
		if (!actorId) {
			throw new ORPCError("UNAUTHORIZED", { message: "Sign in to pay" })
		}

		const [booking] = await db
			.select({
				id: bookings.id,
				clientId: bookings.clientId,
				totalCentavos: bookings.totalCentavos,
			})
			.from(bookings)
			.where(eq(bookings.id, bookingId))
			.limit(1)

		if (!booking || booking.clientId !== actorId) {
			await this.auditService.record({
				domain: AUDIT_DOMAIN_PAYMENTS,
				action: "payment_channel.checkout",
				outcome: "denied",
				actorId,
				targetType: "booking",
				targetId: String(bookingId),
				reason: booking ? "not_owner" : "not_found",
			})
			throw new ORPCError("NOT_FOUND", { message: "Booking not found" })
		}

		const rows = await db
			.select()
			.from(paymentChannels)
			.where(eq(paymentChannels.isEnabled, true))
			.orderBy(asc(paymentChannels.name))

		const channels = rows.flatMap(row => {
			const provider = row.providerCode ? this.providers.findOnline(row.providerCode) : undefined
			if (!provider) return []
			const charge = chargeFor(booking.totalCentavos, row)
			return [
				{
					code: row.code,
					name: row.name,
					convenienceFeeCentavos: charge.convenienceFeeCentavos,
					totalCentavos: charge.totalCentavos,
					// RON-285: brand and Demo marker, so every client shows the same thing.
					brand: provider.display?.brand ?? null,
					colorHint: provider.display?.colorHint ?? null,
					isSimulated: provider.isSimulated === true,
				},
			]
		})

		return { bookingId: booking.id, subtotalCentavos: booking.totalCentavos, channels }
	}
}
