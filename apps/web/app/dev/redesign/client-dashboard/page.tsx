import Link from "next/link"

import { Button } from "@/core/components/ui/button"
import { StatusBadge, type StatusTone } from "@/core/components/ui/status-badge"
import { linkButton } from "@/core/lib/link-button"

import { Certificate } from "../_parts/certificate"
import { ClientShell } from "../_parts/chrome"

const TRANSACTIONS: readonly { ref: string; service: string; when: string; status: string; tone: StatusTone }[] = [
	{ ref: "QSPS-004127", service: "Yellow fever vaccination", when: "Mon, 14 Dec, 9:30 am, NAIA Terminal 3", status: "Awaiting payment", tone: "warning" },
	{ ref: "QSPS-003988", service: "PE, Filipino national", when: "Wed, 2 Dec, 10:00 am, Port of Manila", status: "Completed", tone: "success" },
	{ ref: "QSPS-003411", service: "Duplicate of an ICV", when: "Tue, 3 Nov, 2:00 pm, NAIA Terminal 3", status: "Completed", tone: "success" },
]

export default function ClientDashboardPage() {
	return (
		<ClientShell activeHref="/dashboard">
			<h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Monday, 7 December</h1>

			<section aria-labelledby="next" className="hl-surface mt-8 grid gap-6 p-5 sm:p-6 md:grid-cols-[1fr_auto] md:items-center">
				<div>
					<StatusBadge tone="warning">Awaiting payment</StatusBadge>
					<h2 id="next" className="mt-3 text-lg font-medium">Yellow fever vaccination, Monday 14 December, 9:30 am</h2>
					<p className="hl-t2 mt-1 text-sm">NAIA Terminal 3. Your slot is held until 11:42 am today.</p>
				</div>
				<div className="flex flex-wrap items-center gap-4 md:justify-end">
					<span className="hl-tnum text-2xl font-medium" aria-label="Time left on the hold">1:42:09</span>
					<Link href="#" className={linkButton()}>Pay PHP 800.00</Link>
					<Link href="#" className="hl-quiet hl-t2">Cancel booking</Link>
				</div>
			</section>

			<div className="mt-12 grid gap-12 lg:grid-cols-[1fr_1fr]">
				<section aria-labelledby="docs">
					<div className="flex items-baseline justify-between gap-4">
						<h2 id="docs" className="text-xl font-medium">My documents</h2>
						<Link href="#" className="hl-link text-sm">Open</Link>
					</div>
					<div className="hl-sunken mt-4 flex flex-col items-start gap-4 rounded-xl p-5 sm:p-8">
						<Certificate />
						<Button type="button" variant="outline" className="h-11">Download certificate</Button>
					</div>
				</section>

				<section aria-labelledby="tx" className="min-w-0">
					<div className="flex items-baseline justify-between gap-4">
						<h2 id="tx" className="text-xl font-medium">My transactions</h2>
						<Link href="#" className="hl-link text-sm">See all</Link>
					</div>
					<ul className="mt-4">
						{TRANSACTIONS.map(t => (
							<li key={t.ref} className="hl-line-t hl-row flex min-h-20 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-2 py-4">
								<div className="min-w-0">
									<p className="font-medium">{t.service}</p>
									<p className="hl-t2 text-sm">{t.when}</p>
									<p className="hl-mono hl-t3 text-xs">{t.ref}</p>
								</div>
								<StatusBadge tone={t.tone}>{t.status}</StatusBadge>
							</li>
						))}
					</ul>
				</section>
			</div>
		</ClientShell>
	)
}
