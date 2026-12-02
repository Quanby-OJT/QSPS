import { Module } from "@nestjs/common"

import { RbacModule } from "@/common/rbac/rbac.module"

import { MeDeviceTokensController } from "./me-device-tokens.controller"
import { MeDeviceTokensService } from "./me-device-tokens.service"
import { MeProfileService } from "./me-profile.service"
import { MeSmsController } from "./me-sms.controller"
import { MeSmsService } from "./me-sms.service"
import { MeController } from "./me.controller"

@Module({
	imports: [RbacModule],
	controllers: [MeController, MeSmsController, MeDeviceTokensController],
	providers: [MeProfileService, MeSmsService, MeDeviceTokensService],
})
export class MeModule {}
