import type { Transporter } from "nodemailer"

import type { SmsSender } from "./http-sms.sender.js"

/** Local development only: delivers each SMS as an email so Mailpit can show it. */
export class MailpitSmsSender implements SmsSender {
	constructor(
		private readonly transporter: Transporter,
		private readonly from: string
	) {}

	async send(to: string, text: string): Promise<void> {
		const digits = to.replace(/\D/g, "")
		if (!digits) throw new Error("SMS number has no digits")
		await this.transporter.sendMail({
			from: this.from,
			to: `${digits}@sms.local`,
			subject: `SMS to ${to}`,
			text,
		})
	}
}
