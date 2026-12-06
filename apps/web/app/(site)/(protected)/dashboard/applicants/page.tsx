import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { Empty, EmptyHeader, EmptyTitle } from "@/core/components/ui/empty"
import { getSession } from "@/services/better-auth/auth-server"
import { ApplicantsReport } from "@/features/dashboard/components/applicants-report"
import { permissionAvailability } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"

export const metadata: Metadata = { title: "Applicants and collections" }

export default async function ApplicantsAndCollectionsPage() {
	const session = await getSession()
	if (!session) redirect("/login")

	const access = permissionAvailability(await getAccess(), {
		requiredPermission: "reports.dashboard:read",
	})

	if (access !== "allowed") {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>
						{access === "unavailable"
							? "Could not check report access"
							: "You do not have access to this report"}
					</EmptyTitle>
				</EmptyHeader>
			</Empty>
		)
	}

	return (
		<div className="space-y-4">
			<Link href="/dashboard" className="text-primary text-sm underline">
				Back to dashboard
			</Link>
			<ApplicantsReport userKey={session.user.email} />
		</div>
	)
}
