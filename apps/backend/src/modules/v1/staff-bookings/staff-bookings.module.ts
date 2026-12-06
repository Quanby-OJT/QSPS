import { Module } from "@nestjs/common"

import { ScopeModule } from "@/common/scope/scope.module"

import { BookingsModule } from "../bookings/bookings.module"
import { PaymentsModule } from "../payments/payments.module"
import { StaffBookingsController } from "./staff-bookings.controller"
import { StaffBookingsService } from "./staff-bookings.service"

/**
 * BKG-8: staff reschedule and override. Every change goes through
 * BookingService (DOMAIN-MODEL.md section 6); payments (the RON-292 "mark
 * paid" override) through PaymentService.
 */
@Module({
	imports: [BookingsModule, PaymentsModule, ScopeModule],
	controllers: [StaffBookingsController],
	providers: [StaffBookingsService],
})
export class StaffBookingsModule {}
