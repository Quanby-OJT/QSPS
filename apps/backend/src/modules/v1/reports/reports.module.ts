import { Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { ScopeModule } from "@/common/scope/scope.module"

import { DashboardLayoutsController } from "./dashboard-layouts.controller"
import { DashboardLayoutsService } from "./dashboard-layouts.service"
import { DashboardWidgetsService } from "./dashboard-widgets.service"
import { OperationsReportsService } from "./operations-reports.service"
import { ReportsController } from "./reports.controller"
import { ReportsService } from "./reports.service"

@Module({
	imports: [ScopeModule, ExportModule],
	controllers: [ReportsController, DashboardLayoutsController],
	providers: [
		ReportsService,
		OperationsReportsService,
		DashboardLayoutsService,
		DashboardWidgetsService,
	],
})
export class ReportsModule {}
