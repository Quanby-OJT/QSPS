import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"

import { PolicyService } from "@/common/policy/policy.service"
import { v1 } from "@/config/api-versions.config"

/**
 * MOB-6: the oldest mobile app build that may still be used. Public on
 * purpose: an app that is too old may no longer be able to sign in, and it
 * still has to be told to update. The answer holds only build numbers and
 * store links BOQ publishes, and the default throttle applies. The values are
 * changed through `PUT /v1/policies`, which needs settings.policies:manage.
 */
@Controller()
export class MobileController {
	constructor(private readonly policyService: PolicyService) {}

	@AllowAnonymous()
	@Implement(v1.mobile.minVersion)
	async minVersion() {
		return implement(v1.mobile.minVersion).handler(() => this.policyService.mobileMinVersion())
	}
}
