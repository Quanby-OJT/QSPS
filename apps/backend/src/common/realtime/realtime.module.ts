import { Module } from "@nestjs/common"

import { RealtimeGateway } from "./realtime.gateway"

/** The Socket.IO channel to signed-in apps (see `RealtimeGateway`). */
@Module({
	providers: [RealtimeGateway],
	exports: [RealtimeGateway],
})
export class RealtimeModule {}
