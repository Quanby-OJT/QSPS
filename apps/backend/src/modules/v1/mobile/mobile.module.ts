import { Module } from "@nestjs/common"

import { MobileController } from "./mobile.controller"

/** MOB-6. `PolicyService` comes from the global `PolicyModule`. */
@Module({
	controllers: [MobileController],
})
export class MobileModule {}
