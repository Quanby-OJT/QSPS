import {
	BadRequestException,
	Body,
	Controller,
	HttpCode,
	HttpException,
	Post,
	Res,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { AllowAnonymous, Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import { KioskPaymentStatusInputSchema } from "@repo/contracts"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { KioskService } from "./kiosks.service"

function actorId(session?: UserSession): string | null {
	return session?.user?.id ?? null
}

/**
 * The kiosk screen (PAY-9). No user session: `@AllowAnonymous`, and
 * KioskService refuses (401, audited) any call whose device token does not
 * belong to an active kiosk. Each Booking call also proves the Booking with
 * its Reference Number and the client's birth date. Lookup, pay and receipt
 * use the strict rate limit, so the kiosk cannot be used to guess bookings.
 */
@Controller()
export class KioskController {
	constructor(private readonly kioskService: KioskService) {}

	@AllowAnonymous()
	@Implement(v1.kiosk.device)
	async device() {
		return implement(v1.kiosk.device).handler(({ input }) =>
			this.kioskService.device(input.deviceToken)
		)
	}

	@AllowAnonymous()
	@StrictThrottle()
	@Implement(v1.kiosk.lookup)
	async lookup() {
		return implement(v1.kiosk.lookup).handler(({ input }) => this.kioskService.lookup(input))
	}

	@AllowAnonymous()
	@StrictThrottle()
	@Implement(v1.kiosk.pay)
	async pay() {
		return implement(v1.kiosk.pay).handler(({ input }) => this.kioskService.pay(input))
	}

	@AllowAnonymous()
	@Implement(v1.kiosk.status)
	async status() {
		return implement(v1.kiosk.status).handler(({ input }) => this.kioskService.status(input))
	}

	/**
	 * The e-Receipt to print at the kiosk: POST /api/v1/kiosk/receipt with the
	 * same body as the status call. A plain route because it answers with PDF
	 * bytes; POST so the token and birth date stay out of the URL.
	 */
	@AllowAnonymous()
	@StrictThrottle()
	@Post("v1/kiosk/receipt")
	@HttpCode(200)
	async receipt(@Body() body: unknown, @Res() response: Response): Promise<void> {
		const parsed = KioskPaymentStatusInputSchema.safeParse(body)
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.issues[0]?.message ?? "Invalid request")
		}
		let receipt: Awaited<ReturnType<KioskService["receipt"]>>
		try {
			receipt = await this.kioskService.receipt(parsed.data)
		} catch (error) {
			// The service speaks oRPC errors; this route is plain Nest.
			if (error instanceof ORPCError) throw new HttpException(error.message, error.status)
			throw error
		}
		// A receipt names the client: never cached, anywhere, on a shared device.
		response.setHeader("Cache-Control", "no-store")
		response.setHeader("Content-Type", "application/pdf")
		response.setHeader("Content-Disposition", `inline; filename="${receipt.fileName}"`)
		response.setHeader("Content-Length", String(receipt.pdf.length))
		response.end(receipt.pdf)
	}
}

/** Registering and revoking kiosks (PAY-9): payment settings staff only. */
@Controller()
export class KioskDevicesController {
	constructor(private readonly kioskService: KioskService) {}

	@RequirePermissions("settings.payment-channels:manage")
	@Implement(v1.kioskDevices.list)
	async list() {
		return implement(v1.kioskDevices.list).handler(() => this.kioskService.list())
	}

	@StrictThrottle()
	@RequirePermissions("settings.payment-channels:manage")
	@Implement(v1.kioskDevices.register)
	async register(@Session() session?: UserSession) {
		return implement(v1.kioskDevices.register).handler(({ input }) =>
			this.kioskService.register(input, actorId(session))
		)
	}

	@StrictThrottle()
	@RequirePermissions("settings.payment-channels:manage")
	@Implement(v1.kioskDevices.revoke)
	async revoke(@Session() session?: UserSession) {
		return implement(v1.kioskDevices.revoke).handler(({ input }) =>
			this.kioskService.revoke(input.id, actorId(session))
		)
	}
}
