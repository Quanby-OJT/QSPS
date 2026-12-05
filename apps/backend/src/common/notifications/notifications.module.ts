import { Module } from "@nestjs/common"

import { PdfModule } from "@/common/pdf/pdf.module"
import { RealtimeGateway } from "@/common/realtime/realtime.gateway"
import { RealtimeModule } from "@/common/realtime/realtime.module"
import { PaymentsModule } from "@/modules/v1/payments/payments.module"

import { EMAIL_SENDER } from "./email-sender.token"
import { TemplateEmailSender } from "./email.sender"
import { NotificationWorker } from "./notification.worker"
import { ConfiguredPushSender } from "./push/configured.push-sender"
import { isSocketPush, PUSH_SENDER, type PushSender } from "./push/push-sender"
import { SocketPushSender } from "./push/socket.push-sender"

@Module({
	imports: [PaymentsModule, PdfModule, RealtimeModule],
	providers: [
		{ provide: EMAIL_SENDER, useClass: TemplateEmailSender },
		{
			// PUSH_PROVIDER=socket: push goes to the user's connected apps over
			// Socket.IO. Anything else: the configured device-token sender (FCM).
			provide: PUSH_SENDER,
			inject: [RealtimeGateway],
			useFactory: (realtime: RealtimeGateway): PushSender =>
				isSocketPush() ? new SocketPushSender(realtime) : new ConfiguredPushSender(),
		},
		NotificationWorker,
	],
})
export class NotificationsModule {}
