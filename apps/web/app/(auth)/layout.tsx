import Image from "next/image"
import Link from "next/link"

import { GoldDoubleRule } from "@/core/components/gold-double-rule"
import { SiteFooter } from "@/core/components/site-footer"

/**
 * Sign in, register, MFA, forgot and reset password, verify email (UI-13):
 * the BOQ seal and name, the gold rule, the form in a flat card, and the same
 * footer as the public pages. Flat on `--background`, no photo panel.
 */
export default function AuthLayout({
	children,
}: Readonly<{
	children: React.ReactNode
}>) {
	return (
		<div className="bg-background flex min-h-svh flex-col">
			<header>
				<div className="mx-auto flex min-h-16 max-w-6xl items-center px-4 py-2 sm:px-6 lg:px-8">
					<Link
						href="/"
						className="flex min-h-11 min-w-0 items-center gap-3"
						aria-label="Bureau of Quarantine home"
					>
						<Image
							src="/brand/boq.png"
							alt="Bureau of Quarantine seal"
							width={480}
							height={403}
							priority
							className="h-10 w-auto shrink-0 object-contain sm:h-11"
						/>
						<span className="flex min-w-0 flex-col leading-tight">
							<span className="truncate text-base font-extrabold tracking-tight">
								Bureau of Quarantine
							</span>
							<span className="text-muted-foreground hidden text-xs font-medium sm:inline">
								Quarantine Services and Payment System
							</span>
						</span>
					</Link>
				</div>
				<GoldDoubleRule />
			</header>

			<main className="flex flex-1 flex-col px-4 py-10 sm:px-8">
				<div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
					{children}
				</div>
				<p className="text-muted-foreground mt-10 text-center text-sm">
					Your personal data is handled under the Data Privacy Act of 2012.{" "}
					<Link
						href="/"
						className="text-primary inline-flex min-h-11 items-center underline-offset-4 hover:underline"
					>
						Back to home
					</Link>
				</p>
			</main>

			<SiteFooter />
		</div>
	)
}
