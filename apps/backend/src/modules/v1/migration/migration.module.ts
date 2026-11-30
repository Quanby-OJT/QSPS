import { Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { LocationsModule } from "@/modules/v1/locations/locations.module"
import { ServicesModule } from "@/modules/v1/services/services.module"

import { ImportReportController } from "./import-report.controller"
import { ImportService } from "./import.service"
import { ImportsController } from "./imports.controller"

/** MIG-1: legacy import batches (Flow F). */
@Module({
	imports: [LocationsModule, ServicesModule, ExportModule],
	controllers: [ImportsController, ImportReportController],
	providers: [ImportService],
})
export class MigrationModule {}
