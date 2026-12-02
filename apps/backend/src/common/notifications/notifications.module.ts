import { Module } from "@nestjs/common"

import { PdfModule } from "@/common/pdf/pdf.module"
import { PaymentsModule } from "@/modules/v1/payments/payments.module"

import { EMAIL_SENDER } from "./email-sender.token"
import { TemplateEmailSender } from "./email.sender"
import { NotificationWorker } from "./notification.worker"
import { ConfiguredPushSender } from "./push/configured.push-sender"
import { PUSH_SENDER } from "./push/push-sender"

@Module({
	imports: [PaymentsModule, PdfModule],
	providers: [
		{ provide: EMAIL_SENDER, useClass: TemplateEmailSender },
		{ provide: PUSH_SENDER, useClass: ConfiguredPushSender },
		NotificationWorker,
	],
})
export class NotificationsModule {}
