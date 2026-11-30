import { Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { StorageModule } from "@/common/storage/storage.module"
import { LocationsModule } from "@/modules/v1/locations/locations.module"
import { ServicesModule } from "@/modules/v1/services/services.module"

import { ImportReportController } from "./import-report.controller"
import { ImportService } from "./import.service"
import { ImportsController } from "./imports.controller"
import { LegacyUsersService } from "./legacy-users.service"
import { TurnoverController, TurnoverDownloadController } from "./turnover.controller"
import { TurnoverService } from "./turnover.service"

/** MIG-1 legacy import batches (Flow F) and MIG-6 turnover exports. */
@Module({
	imports: [LocationsModule, ServicesModule, ExportModule, StorageModule],
	controllers: [
		ImportsController,
		ImportReportController,
		TurnoverController,
		TurnoverDownloadController,
	],
	providers: [ImportService, LegacyUsersService, TurnoverService],
})
export class MigrationModule {}
