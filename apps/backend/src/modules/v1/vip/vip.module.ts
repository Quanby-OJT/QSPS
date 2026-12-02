import { Module } from "@nestjs/common"

import { ScopeModule } from "@/common/scope/scope.module"
import { FormsModule } from "@/modules/v1/forms/forms.module"
import { PoliciesModule } from "@/modules/v1/policies/policies.module"

import { BookingsModule } from "../bookings/bookings.module"
import { WalkInModule } from "../walk-in/walk-in.module"
import { VipController } from "./vip.controller"
import { VipService } from "./vip.service"

/**
 * BKG-7: VIP Bookings. The Booking goes through BookingService
 * (DOMAIN-MODEL.md section 6); the client lookup is the walk-in one (PRC-2)
 * and the questionnaire and policies are the same as online booking.
 */
@Module({
	imports: [BookingsModule, FormsModule, PoliciesModule, ScopeModule, WalkInModule],
	controllers: [VipController],
	providers: [VipService],
})
export class VipModule {}
