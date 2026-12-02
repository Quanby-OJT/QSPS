import { Global, Module } from "@nestjs/common"

import { ChangeApprovalController } from "./change-approval.controller"
import { ChangeApprovalService } from "./change-approval.service"

/**
 * ADM-10: major configuration changes held for Super Admin approval.
 *
 * Global because the owning services of four epics (services, policies, RBAC,
 * payments) call {@link ChangeApprovalService.submit} before they write, and
 * register how their change is applied on approval.
 */
@Global()
@Module({
	controllers: [ChangeApprovalController],
	providers: [ChangeApprovalService],
	exports: [ChangeApprovalService],
})
export class ChangeApprovalModule {}
