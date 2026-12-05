import { Injectable, Logger } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, eq } from "drizzle-orm"

import type {
	DemoCheckout,
	DemoCheckoutComplete,
	DemoCheckoutQuery,
	DemoCheckoutResult,
} from "@repo/contracts"
import { bookings, payments } from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"
import { PaymentService } from "@/modules/v1/payments/payments.service"
import type { PaymentProvider } from "@/modules/v1/payments/providers/payment-provider"
import { PaymentProviderRegistry } from "@/modules/v1/payments/providers/provider-registry"

/** The same answer for every refusal, so a link cannot be probed. */
function notFound(): never {
	throw new ORPCError("NOT_FOUND", { message: "Demo checkout not found" })
}

/**
 * RON-285 / RON-286: the mock checkout behind the demo gateways' links.
 *
 * Exists only while DEMO_MODE is on; otherwise every call answers 404, as do
 * a wrong link signature, an unknown gateway and an unknown transaction. The
 * outcome the person picks becomes a notification signed by the gateway and
 * goes through `PaymentService.handleNotification`, the same code the public
 * notification route runs: signature check, payment_events de-duplication,
 * `confirm` (receipt, booking paid) or failed/expired.
 */
@Injectable()
export class DemoCheckoutService {
	private readonly logger = new Logger(DemoCheckoutService.name)

	constructor(
		private readonly providers: PaymentProviderRegistry,
		private readonly paymentService: PaymentService
	) {}

	async get(input: DemoCheckoutQuery): Promise<DemoCheckout> {
		const { provider, payment } = await this.open(input)
		return {
			providerCode: provider.code,
			brand: provider.display?.brand ?? provider.code,
			brandName: provider.display?.brandName ?? provider.code,
			colorHint: provider.display?.colorHint ?? "#444444",
			transactionNumber: input.transactionNumber,
			referenceNumber: payment.referenceNumber,
			amountCentavos: payment.amountCentavos,
			status: payment.status,
			isSimulated: true,
		}
	}

	async complete(input: DemoCheckoutComplete, now: Date = new Date()): Promise<DemoCheckoutResult> {
		const { provider, payment } = await this.open(input)
		const simulator = provider.simulator
		if (!simulator) notFound()

		const notification = simulator.notificationFor({
			providerReference: input.transactionNumber,
			outcome: input.outcome,
			amountCentavos: payment.amountCentavos,
		})
		const outcome = await this.paymentService.handleNotification(provider.code, notification, now)
		this.logger.log({
			event: "demo.checkout.complete",
			providerCode: provider.code,
			paymentId: payment.id,
			outcome: input.outcome,
			notification: outcome,
		})

		const [after] = await db
			.select({ status: payments.status })
			.from(payments)
			.where(eq(payments.id, payment.id))
			.limit(1)
		return {
			outcome: input.outcome,
			status: after?.status ?? payment.status,
			redirectUrl: input.return,
		}
	}

	/** DEMO_MODE on, a simulator, a matching link signature and a known payment; else 404. */
	private async open(input: DemoCheckoutQuery): Promise<{
		provider: PaymentProvider
		payment: {
			id: number
			amountCentavos: number
			status: DemoCheckout["status"]
			referenceNumber: string
		}
	}> {
		if (!env.DEMO_MODE) notFound()
		const provider = this.providers.findOnline(input.providerCode)
		if (!provider?.simulator || !provider.isSimulated) notFound()
		if (!provider.simulator.verifyCheckoutLink(input.transactionNumber, input.return, input.sig)) {
			notFound()
		}

		const [payment] = await db
			.select({
				id: payments.id,
				amountCentavos: payments.amountCentavos,
				status: payments.status,
				referenceNumber: bookings.referenceNumber,
			})
			.from(payments)
			.innerJoin(bookings, eq(bookings.id, payments.bookingId))
			.where(
				and(
					eq(payments.providerCode, provider.code),
					eq(payments.providerReference, input.transactionNumber)
				)
			)
			.limit(1)
		if (!payment) notFound()
		return { provider, payment }
	}
}
