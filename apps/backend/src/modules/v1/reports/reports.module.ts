import { Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { ScopeModule } from "@/common/scope/scope.module"

import { CustomReportsController } from "./custom-reports.controller"
import { CustomReportsService } from "./custom-reports.service"
import { DashboardLayoutsController } from "./dashboard-layouts.controller"
import { DashboardLayoutsService } from "./dashboard-layouts.service"
import { DashboardWidgetsService } from "./dashboard-widgets.service"
import { OperationsReportsService } from "./operations-reports.service"
import { ReportsController } from "./reports.controller"
import { ReportsService } from "./reports.service"
import { SalesReportExportService } from "./sales-report-export.service"
import { SalesReportController } from "./sales-report.controller"
import { SalesReportService } from "./sales-report.service"
import { StaffActivityController } from "./staff-activity.controller"
import { StaffActivityService } from "./staff-activity.service"

@Module({
	imports: [ScopeModule, ExportModule],
	controllers: [
		ReportsController,
		StaffActivityController,
		SalesReportController,
		DashboardLayoutsController,
		CustomReportsController,
	],
	providers: [
		ReportsService,
		OperationsReportsService,
		StaffActivityService,
		SalesReportService,
		SalesReportExportService,
		DashboardLayoutsService,
		DashboardWidgetsService,
		CustomReportsService,
	],
})
export class ReportsModule {}
