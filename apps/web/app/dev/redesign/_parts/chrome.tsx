import Image from "next/image"
import Link from "next/link"
import { ArrowDown01Icon, Menu01Icon, Notification01Icon } from "@hugeicons/core-free-icons"

import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { ThemeToggle } from "@/core/components/theme-toggle"
import { linkButton } from "@/core/lib/link-button"
import { navItems } from "@/features/dashboard/lib/nav-items"

import { Icon } from "./icon"

export function Seal({ className = "h-10" }: { className?: string }) {
	return (
		<Image
			src="/brand/boq.png"
			alt="Bureau of Quarantine seal"
			width={480}
			height={403}
			className={`${className} w-auto shrink-0 object-contain`}
		/>
	)
}

function Wordmark({ compact = false }: { compact?: boolean }) {
	return (
		<span className="flex min-w-0 items-center gap-3">
			<Seal />
			{compact ? (
				<span className="flex flex-col leading-snug">
					<span className="text-base font-medium">QSPS</span>
					<span className="hl-t3 text-xs">Bureau of Quarantine</span>
				</span>
			) : (
				<span className="flex flex-col leading-snug">
					<span className="text-base font-medium max-sm:w-24">Bureau of Quarantine</span>
					<span className="hl-t3 text-xs max-sm:hidden">Quarantine Services and Payment System</span>
				</span>
			)}
		</span>
	)
}

/** Public header: wordmark left, links right, one primary button. Links collapse under md. */
export function PublicBar() {
	return (
		<header className="hl-line-b">
			<div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:px-8">
				<Link href="/dev/redesign/home" aria-label="Bureau of Quarantine home" className="min-w-0">
					<Wordmark />
				</Link>
				<nav aria-label="Main" className="flex shrink-0 items-center gap-1 text-sm">
					<Link href="#services" className="hl-quiet hl-t2 max-md:hidden">Services</Link>
					<Link href="#verify" className="hl-quiet hl-t2 max-md:hidden">Verify a document</Link>
					<Link href="#help" className="hl-quiet hl-t2 max-md:hidden">Help</Link>
					<ThemeToggle />
					<Link href="/dev/redesign/sign-in" className="hl-quiet hl-t2 max-sm:hidden">Sign in</Link>
					<Link href="/dev/redesign/client-booking" className={linkButton({ className: "ms-2 max-sm:px-4" })}>
						Book now
					</Link>
				</nav>
			</div>
		</header>
	)
}

export function PublicFooter() {
	return (
		<footer id="help" className="hl-band">
			<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-8 text-sm sm:px-6 lg:px-8">
				<span className="flex items-center gap-3">
					<Seal className="h-10" />
					<span className="font-medium">Bureau of Quarantine</span>
				</span>
				<nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 opacity-85">
					<Link href="#help" className="hover:underline">Help</Link>
					<Link href="#help" className="hover:underline">Terms and policies</Link>
					<Link href="#help" className="hover:underline">Privacy Notice</Link>
					<Link href="#help" className="hover:underline">BOQ website</Link>
				</nav>
			</div>
		</footer>
	)
}

/** The 36 real nav items, grouped by job. Groups the page is in are open; the rest are folded. */
const GROUPS = [
	{ label: "Front desk", hrefs: ["/processing", "/processing/walk-in", "/processing/approvals", "/seminars", "/processing/sync"], open: true },
	{ label: "Bookings", hrefs: ["/manage-bookings", "/expedite-requests", "/vip-bookings"], open: true },
	{ label: "Payments", hrefs: ["/cashier", "/my-collections", "/payment-exceptions", "/refunds", "/collection-reports"], open: true },
	{ label: "Reports", hrefs: ["/staff-activity", "/transaction-monitor", "/sales-reports", "/custom-reports", "/operations-reports", "/audit-log"], open: false },
	{ label: "Administration", hrefs: ["/user-management", "/locations", "/services", "/forms", "/schedules", "/payment-channels", "/kiosks", "/announcements", "/policies", "/change-approvals", "/data-import", "/turnover"], open: false },
] as const

function NavLink({ href, activeHref }: { href: string; activeHref: string }) {
	const item = navItems.find(i => i.href === href)
	if (!item) return null

	return (
		<span className="hl-nav text-sm" aria-current={href === activeHref ? "page" : undefined}>
			<Icon icon={item.icon} className="size-4 shrink-0" />
			<span className="truncate">{item.label}</span>
		</span>
	)
}

function NavList({ activeHref }: { activeHref: string }) {
	return (
		<nav aria-label="Workspace" className="flex flex-col gap-1">
			<NavLink href="/dashboard" activeHref={activeHref} />
			{GROUPS.map(group => (
				<details key={group.label} open={group.open || (group.hrefs as readonly string[]).includes(activeHref)} className="group mt-4">
					<summary className="hl-t3 flex min-h-8 cursor-pointer list-none items-center justify-between rounded-lg px-3 text-xs font-medium hover:text-(color:--h-text)">
						{group.label}
						<Icon icon={ArrowDown01Icon} className="size-4 transition-transform group-open:rotate-180" />
					</summary>
					<div className="mt-1 flex flex-col gap-1">
						{group.hrefs.map(href => (
							<NavLink key={href} href={href} activeHref={activeHref} />
						))}
					</div>
				</details>
			))}
		</nav>
	)
}

/** Staff workspace: a navy station strip, a light grouped rail from lg, a menu sheet below. */
export function StaffShell({
	activeHref,
	title,
	children,
}: {
	activeHref: string
	title: string
	children: React.ReactNode
}) {
	return (
		<div className="flex min-h-[calc(100svh-28px)] flex-col">
			<div className="hl-band flex min-h-10 items-center justify-between gap-4 px-4 text-sm sm:px-6">
				<span className="flex min-w-0 items-center gap-4">
					<span className="truncate font-medium">NAIA Terminal 3</span>
					<span className="truncate opacity-75 max-sm:hidden">Monday, 7 December 2026</span>
				</span>
				<span className="flex items-center gap-2 opacity-90">
					<span aria-hidden className="size-2 rounded-full bg-[oklch(0.75_0.14_152)]" />
					Offline sync up to date
				</span>
			</div>
			<div className="flex flex-1">
				<aside className="hl-line-r hidden w-60 shrink-0 bg-(--h-surface) lg:block">
					<div className="sticky top-0 flex max-h-svh flex-col gap-4 overflow-y-auto p-4">
						<Wordmark compact />
						<NavList activeHref={activeHref} />
					</div>
				</aside>
				<div className="flex min-w-0 flex-1 flex-col">
					<header className="hl-line-b flex min-h-14 items-center gap-3 bg-(--h-surface) px-4 sm:px-6">
						<details className="relative lg:hidden">
							<summary className="hl-quiet cursor-pointer list-none" aria-label="Open menu">
								<Icon icon={Menu01Icon} className="size-5" />
							</summary>
							<div className="hl-surface absolute left-0 top-12 z-20 max-h-[70svh] w-72 overflow-y-auto p-3 shadow-lg">
								<NavList activeHref={activeHref} />
							</div>
						</details>
						<h2 className="min-w-0 flex-1 truncate text-base font-medium">{title}</h2>
						<ThemeToggle />
						<button type="button" aria-label="Notifications" className="hl-quiet">
							<Icon icon={Notification01Icon} className="size-5" />
						</button>
						<span className="flex items-center gap-3">
							<Avatar className="size-9">
								<AvatarFallback>MR</AvatarFallback>
							</Avatar>
							<span className="hidden flex-col text-sm leading-snug xl:flex">
								<span className="font-medium">Marites Reyes</span>
								<span className="hl-t3 text-xs">Super Admin</span>
							</span>
						</span>
					</header>
					<main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
				</div>
			</div>
		</div>
	)
}

const CLIENT_NAV = ["/dashboard", "/book", "/transactions", "/documents"] as const

/** Client header: wordmark and avatar, then the four client links. The current page is a surface step. */
export function ClientShell({
	activeHref,
	children,
}: {
	activeHref: (typeof CLIENT_NAV)[number]
	children: React.ReactNode
}) {
	const items = navItems.filter(item => (CLIENT_NAV as readonly string[]).includes(item.href))

	return (
		<>
			<header className="hl-line-b bg-(--h-surface)">
				<div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
					<Link href="/dev/redesign/home" aria-label="Bureau of Quarantine home" className="min-w-0">
						<Wordmark />
					</Link>
					<span className="flex items-center gap-2">
						<ThemeToggle />
						<Avatar className="size-9">
							<AvatarFallback>JD</AvatarFallback>
						</Avatar>
					</span>
				</div>
				<nav aria-label="My account" className="mx-auto max-w-7xl px-4 pb-3 text-sm sm:px-6 lg:px-8">
					<div className="hidden gap-1 md:flex">
						{items.map(item => (
							<span key={item.href} className="hl-nav" aria-current={item.href === activeHref ? "page" : undefined}>
								<Icon icon={item.icon} className="size-4" />
								{item.label}
							</span>
						))}
					</div>
					<details className="group relative md:hidden">
						<summary className="hl-nav hl-sunken cursor-pointer list-none justify-between">
							<span className="flex items-center gap-3">
								<Icon icon={(items.find(i => i.href === activeHref) ?? items[0]!).icon} className="size-4" />
								{(items.find(i => i.href === activeHref) ?? items[0]!).label}
							</span>
							<Icon icon={ArrowDown01Icon} className="size-4 transition-transform group-open:rotate-180" />
						</summary>
						<div className="hl-surface absolute inset-x-0 top-11 z-20 flex flex-col gap-1 p-2 shadow-lg">
							{items.map(item => (
								<span key={item.href} className="hl-nav" aria-current={item.href === activeHref ? "page" : undefined}>
									<Icon icon={item.icon} className="size-4" />
									{item.label}
								</span>
							))}
						</div>
					</details>
				</nav>
			</header>
			<main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">{children}</main>
		</>
	)
}
