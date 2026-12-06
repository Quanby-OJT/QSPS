import type { Route } from "next"
import Link from "next/link"
import { Clock01Icon } from "@hugeicons/core-free-icons"

import { PageHeader } from "@/core/components/page-header"
import { buttonVariants } from "@/core/components/ui/button"

/**
 * RON-297: shown on the client's Expedite request page to a staff account
 * that cannot decide requests. Clients send expedite requests; staff with
 * the approval key are sent to Expedite requests instead.
 */
export function StaffExpediteNotice() {
	return (
		<section className="flex w-full max-w-3xl flex-col gap-6">
			<PageHeader icon={Clock01Icon} title="Expedite request" />
			<div className="bg-card flex flex-col gap-3 rounded-xl border p-4" role="status">
				<p className="text-sm font-medium">This page is for clients.</p>
				<p className="text-muted-foreground text-sm">
					Clients ask here for a date with no open slots. BOQ staff with the expedite approval
					permission review those requests on the Expedite requests page. Filing a request on behalf
					of a walk-in client is not available.
				</p>
				<div>
					<Link href={"/dashboard" as Route} className={buttonVariants({ variant: "outline" })}>
						Back to the dashboard
					</Link>
				</div>
			</div>
		</section>
	)
}
