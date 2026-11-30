import { Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { ScopeModule } from "@/common/scope/scope.module"

import { OperationsReportsService } from "./operations-reports.service"
import { ReportsController } from "./reports.controller"
import { ReportsService } from "./reports.service"
import { StaffActivityController } from "./staff-activity.controller"
import { StaffActivityService } from "./staff-activity.service"

@Module({
	imports: [ScopeModule, ExportModule],
	controllers: [ReportsController, StaffActivityController],
	providers: [ReportsService, OperationsReportsService, StaffActivityService],
})
export class ReportsModule {}
