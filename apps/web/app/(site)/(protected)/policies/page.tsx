import type { Metadata } from "next"

import { RoleDashboardDefaults } from "@/features/dashboard/components/role-dashboard-defaults"
import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { PoliciesView } from "@/features/policies/components/policies-view"
import { PolicyDocumentsSection } from "@/features/policies/components/policy-documents-section"

export const metadata: Metadata = { title: "Policies" }

export default async function PoliciesPage() {
	const access = await getAccess()
	const canManageDefaults =
		access.status === "loaded" &&
		canAccess(access, { requiredPermission: "settings.policies:manage" })

	return (
		<div className="flex w-full flex-col gap-6">
			<PoliciesView />
			<PolicyDocumentsSection />
			{canManageDefaults && <RoleDashboardDefaults />}
		</div>
	)
}
