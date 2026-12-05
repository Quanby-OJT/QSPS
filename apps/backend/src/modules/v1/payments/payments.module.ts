import { Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { PdfModule } from "@/common/pdf/pdf.module"
import { ScopeModule } from "@/common/scope/scope.module"
import { StorageModule } from "@/common/storage/storage.module"

import { BookingsModule } from "../bookings/bookings.module"
import { CashierController } from "./cashier.controller"
import { CashierService } from "./cashier.service"
import {
	CollectionReportsController,
	MyCollectionsController,
} from "./collection-reports.controller"
import { CollectionReportService } from "./collection-reports.service"
import { DemoChannelsSyncService } from "./demo-channels-sync.service"
import { KioskController, KioskDevicesController } from "./kiosks.controller"
import { KioskService } from "./kiosks.service"
import { PaymentExceptionsController } from "./payment-exceptions.controller"
import { PaymentExceptionsService } from "./payment-exceptions.service"
import { PaymentChannelsController } from "./payment-channels.controller"
import { PaymentChannelService } from "./payment-channels.service"
import { PaymentNotificationsController } from "./payment-notifications.controller"
import { PaymentsController } from "./payments.controller"
import { PaymentService } from "./payments.service"
import { PAYMENT_PROVIDERS } from "./providers/payment-provider"
import { buildPaymentProviders, PaymentProviderRegistry } from "./providers/provider-registry"
import { ReceiptsController } from "./receipts.controller"
import { ReceiptService } from "./receipts.service"
import { RefundRequestsController } from "./refund-requests.controller"
import { RefundRequestService } from "./refund-requests.service"
import { SettlementController } from "./settlement/settlement.controller"
import { SettlementService } from "./settlement/settlement.service"

@Module({
	imports: [BookingsModule, ExportModule, PdfModule, ScopeModule, StorageModule],
	controllers: [
		PaymentsController,
		PaymentNotificationsController,
		ReceiptsController,
		PaymentChannelsController,
		CashierController,
		PaymentExceptionsController,
		RefundRequestsController,
		KioskController,
		KioskDevicesController,
		MyCollectionsController,
		CollectionReportsController,
		SettlementController,
	],
	providers: [
		PaymentService,
		PaymentChannelService,
		ReceiptService,
		CashierService,
		PaymentExceptionsService,
		RefundRequestService,
		KioskService,
		CollectionReportService,
		DemoChannelsSyncService,
		SettlementService,
		PaymentProviderRegistry,
		{ provide: PAYMENT_PROVIDERS, useFactory: buildPaymentProviders },
	],
	// Exported so the cashier flow (PAY-4) and the re-query job (PAY-6) call
	// PaymentService instead of writing `payments` themselves.
	// RON-285: the demo checkout (modules/v1/demo) reads the registry for its simulators.
	exports: [PaymentService, ReceiptService, PaymentProviderRegistry],
})
export class PaymentsModule {}
