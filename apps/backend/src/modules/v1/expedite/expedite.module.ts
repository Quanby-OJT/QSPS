import { Module } from "@nestjs/common"

import { ScopeModule } from "@/common/scope/scope.module"
import { StorageModule } from "@/common/storage/storage.module"
import { FormsModule } from "@/modules/v1/forms/forms.module"
import { PoliciesModule } from "@/modules/v1/policies/policies.module"

import { BookingsModule } from "../bookings/bookings.module"
import { ExpediteController } from "./expedite.controller"
import { ExpediteService } from "./expedite.service"

/**
 * BKG-6: Expedite Bookings. Requests, approvals and rejections change the
 * Booking through BookingService (DOMAIN-MODEL.md section 6); the
 * questionnaire, policies and uploads are the same as online booking
 * (FRM-2, ADM-9).
 */
@Module({
	imports: [BookingsModule, FormsModule, PoliciesModule, ScopeModule, StorageModule],
	controllers: [ExpediteController],
	providers: [ExpediteService],
})
export class ExpediteModule {}
