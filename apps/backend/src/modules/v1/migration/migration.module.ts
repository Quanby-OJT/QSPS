import { Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { StorageModule } from "@/common/storage/storage.module"
import { BookingsModule } from "@/modules/v1/bookings/bookings.module"
import { CertificatesModule } from "@/modules/v1/certificates/certificates.module"
import { LocationsModule } from "@/modules/v1/locations/locations.module"
import { PaymentsModule } from "@/modules/v1/payments/payments.module"
import { ServicesModule } from "@/modules/v1/services/services.module"

import { ImportReportController } from "./import-report.controller"
import { ImportService } from "./import.service"
import { ImportsController } from "./imports.controller"
import { LegacyCodeMappingsService } from "./legacy-code-mappings.service"
import { LegacyUsersService } from "./legacy-users.service"
import { TurnoverController, TurnoverDownloadController } from "./turnover.controller"
import { TurnoverService } from "./turnover.service"

/** MIG-1 to MIG-4 legacy import batches (Flow F) and MIG-6 turnover exports. */
@Module({
	imports: [
		LocationsModule,
		ServicesModule,
		BookingsModule,
		PaymentsModule,
		// MIG-4: legacy documents are written through DocumentService.importLegacy.
		CertificatesModule,
		ExportModule,
		StorageModule,
	],
	controllers: [
		ImportsController,
		ImportReportController,
		TurnoverController,
		TurnoverDownloadController,
	],
	providers: [ImportService, LegacyUsersService, LegacyCodeMappingsService, TurnoverService],
})
export class MigrationModule {}
