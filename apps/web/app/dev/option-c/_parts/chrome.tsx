import Image from "next/image"
import Link from "next/link"
import { ArrowDown01Icon, Menu01Icon, Notification01Icon } from "@hugeicons/core-free-icons"

import { ThemeToggle } from "@/core/components/theme-toggle"
import { navItems } from "@/features/dashboard/lib/nav-items"

import { Icon } from "./icon"

function Seal({ className = "h-10" }: { className?: string }) {
	return <Image src="/brand/boq.png" alt="Bureau of Quarantine seal" width={480} height={403} className={`${className} w-auto`} />
}

export function PublicBar({ active }: { active?: "home" | "sign-in" }) {
	return (
		<header className="oc-line-b" style={{ background: "var(--c-bg)" }}>
			<div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
				<Link href="/dev/option-c/home" className="flex items-center gap-3 rounded-full">
					<Seal />
					<span className="oc-h text-lg leading-tight">
						QSPS
						<span className="oc-t2 block text-xs font-normal max-sm:sr-only">Bureau of Quarantine</span>
					</span>
				</Link>
				<nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
					<Link href="/dev/option-c/home#services" className="oc-nav max-md:hidden">Services</Link>
					<Link href="/dev/option-c/home#verify" className="oc-nav max-md:hidden">Verify a document</Link>
					<Link href="/dev/option-c/sign-in" className="oc-nav" aria-current={active === "sign-in" ? "page" : undefined}>
						Sign in
					</Link>
					<ThemeToggle />
				</nav>
			</div>
		</header>
	)
}

const SEALS = [
	{ src: "/brand/boq.png", alt: "Bureau of Quarantine", w: 480, h: 403 },
	{ src: "/brand/doh.png", alt: "Department of Health", w: 480, h: 480 },
	{ src: "/brand/ph.png", alt: "Republic of the Philippines", w: 480, h: 480 },
	{ src: "/brand/who.png", alt: "World Health Organization", w: 480, h: 480 },
] as const

export function PublicFooter() {
	return (
		<footer className="oc-band">
			<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-8 text-sm sm:px-6 lg:px-8">
				<div className="flex items-center gap-4">
					{SEALS.map(s => (
						<span key={s.src} className="flex size-12 items-center justify-center rounded-full bg-white p-1.5">
							<Image src={s.src} alt={s.alt} width={s.w} height={s.h} className="max-h-full w-auto" />
						</span>
					))}
				</div>
				<nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
					<Link href="#" className="hover:underline">Help</Link>
					<Link href="#" className="hover:underline">Terms and policies</Link>
					<Link href="#" className="hover:underline">Privacy Notice</Link>
					<Link href="#" className="hover:underline">BOQ website</Link>
				</nav>
			</div>
		</footer>
	)
}

/** The real nav items, grouped by job. Groups the page is in are open; the rest are folded. */
const GROUPS = [
	{ label: "Front desk", hrefs: ["/processing", "/processing/walk-in", "/processing/approvals", "/seminars", "/processing/sync"], open: true },
	{ label: "Bookings", hrefs: ["/manage-bookings", "/expedite-requests", "/vip-bookings"], open: false },
	{ label: "Payments", hrefs: ["/cashier", "/my-collections", "/payment-exceptions", "/refunds", "/collection-reports"], open: false },
	{ label: "Reports", hrefs: ["/staff-activity", "/transaction-monitor", "/sales-reports", "/custom-reports", "/operations-reports", "/audit-log"], open: false },
	{ label: "Administration", hrefs: ["/user-management", "/locations", "/services", "/forms", "/schedules", "/payment-channels", "/kiosks", "/announcements", "/policies", "/change-approvals", "/data-import", "/turnover"], open: false },
] as const

function NavLink({ href, activeHref }: { href: string; activeHref: string }) {
	const item = navItems.find(i => i.href === href)
	if (!item) return null

	return (
		<span className="oc-nav" aria-current={href === activeHref ? "page" : undefined}>
			<Icon icon={item.icon} className="size-4 shrink-0" />
			<span className="truncate">{item.label}</span>
		</span>
	)
}

function NavList({ activeHref }: { activeHref: string }) {
	return (
		<nav aria-label="Workspace" className="flex flex-col gap-0.5">
			<NavLink href="/dashboard" activeHref={activeHref} />
			{GROUPS.map(group => (
				<details key={group.label} open={group.open || (group.hrefs as readonly string[]).includes(activeHref)} className="group mt-3">
					<summary className="oc-t3 flex min-h-8 cursor-pointer list-none items-center justify-between rounded-lg px-3 text-xs font-bold">
						{group.label}
						<Icon icon={ArrowDown01Icon} className="size-4 transition-transform group-open:rotate-180" />
					</summary>
					<div className="mt-1 flex flex-col gap-0.5">
						{group.hrefs.map(href => (
							<NavLink key={href} href={href} activeHref={activeHref} />
						))}
					</div>
				</details>
			))}
		</nav>
	)
}

/** Staff workspace in compact density: a navy station strip, a grouped rail from lg, a menu below. */
export function StaffShell({ activeHref, children }: { activeHref: string; children: React.ReactNode }) {
	return (
		<div className="oc-dense flex min-h-[calc(100svh-28px)] flex-col">
			<div className="oc-band flex min-h-10 items-center justify-between gap-4 px-4 text-sm sm:px-6">
				<span className="flex min-w-0 items-center gap-3">
					<Seal className="h-6" />
					<span className="font-bold">QSPS Staff</span>
					<span className="max-sm:hidden" style={{ opacity: 0.8 }}>Station: Manila Airport (NAIA)</span>
				</span>
				<span className="flex items-center gap-2">
					<Icon icon={Notification01Icon} className="size-4" />
					<span className="max-sm:sr-only">Liza Fernandez, Processing Officer</span>
					<ThemeToggle />
				</span>
			</div>
			<div className="flex min-h-0 flex-1">
				<aside className="oc-line-t hidden w-60 shrink-0 overflow-y-auto border-r p-3 lg:block" style={{ borderColor: "var(--c-line)" }}>
					<NavList activeHref={activeHref} />
				</aside>
				<div className="min-w-0 flex-1">
					<details className="oc-line-b lg:hidden">
						<summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-bold">
							<Icon icon={Menu01Icon} className="size-4" /> Menu
						</summary>
						<div className="p-3">
							<NavList activeHref={activeHref} />
						</div>
					</details>
					<main className="p-4 sm:p-6">{children}</main>
				</div>
			</div>
		</div>
	)
}
