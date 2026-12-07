"use client"

import { useCallback, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
	AccountSetting01Icon,
	ArrowDown01Icon,
	ArrowReloadHorizontalIcon,
	Logout01Icon,
	SecurityCheckIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { type PermissionName } from "@repo/contracts"

import { Avatar, AvatarFallback, AvatarImage } from "@/core/components/ui/avatar"
import { Button } from "@/core/components/ui/button"
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/core/components/ui/collapsible"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
	useSidebar,
} from "@/core/components/ui/sidebar"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { cn } from "@/core/lib/utils"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"
import {
	getAccessibleNavItems,
	getActiveNavHref,
	isAdminGroupDefaultOpen,
	knownDashboardHrefs,
} from "@/features/dashboard/lib/nav-items"

/** UI-3 (D8): the person's last open/closed choice for Administration, kept per browser. */
const ADMIN_OPEN_KEY = "qsps.sidebar.admin-open"

function readSavedAdminOpen(): boolean | null {
	try {
		const saved = window.localStorage.getItem(ADMIN_OPEN_KEY)
		return saved === null ? null : saved === "1"
	} catch {
		return null
	}
}

interface SidebarUser {
	name: string | null
	email: string
	image: string | null
}

type SidebarAccess =
	| {
			status: "loaded"
			roles: string[]
			permissions: PermissionName[]
	  }
	| {
			status: "error"
			roles: []
			permissions: []
	  }

interface AppSidebarProps {
	user: SidebarUser
	access: SidebarAccess
}

function getInitials(user: SidebarUser): string {
	const source = user.name?.trim() || user.email
	const initials = source
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map(part => part[0]?.toUpperCase())
		.join("")

	return initials || "U"
}

export function AppSidebar({ user, access }: AppSidebarProps) {
	const pathname = usePathname()
	const router = useRouter()
	const { isMobile, setOpenMobile } = useSidebar()
	const signOut = useSignOutMutation()
	const items = getAccessibleNavItems(access)
	const mainItems = items.filter(item => !item.section)
	const adminItems = items.filter(item => item.section === "Administration")
	// Only the most specific link is active, so Approvals and Processing are
	// not both highlighted on /processing/approvals (PRC-3).
	// A page the role has no link to (e.g. /processing/walk-in) highlights nothing (D12).
	const activeHref = getActiveNavHref(
		pathname,
		items.map(item => item.href),
		knownDashboardHrefs
	)
	const isAdminActive = adminItems.some(item => item.href === activeHref)
	// The saved choice is read only after hydration, so the server HTML and the
	// first client render both use the default rule.
	const hydrated = useHydrated()
	const [adminChoice, setAdminChoice] = useState<boolean | null>(null)
	const adminOpen =
		adminChoice ??
		(hydrated ? readSavedAdminOpen() : null) ??
		isAdminGroupDefaultOpen(items, activeHref)
	const onAdminOpenChange = (open: boolean) => {
		setAdminChoice(open)
		try {
			window.localStorage.setItem(ADMIN_OPEN_KEY, open ? "1" : "0")
		} catch {
			// Private mode: the choice lasts until reload.
		}
	}
	const displayName = user.name?.trim() || "Account"
	const closeMobileSidebarOnSelect = useCallback(() => {
		if (isMobile) {
			setOpenMobile(false)
		}
	}, [isMobile, setOpenMobile])

	return (
		<Sidebar collapsible="icon">
			{/* Same height and bottom line as SiteHeader (h-14 border-b), so the two lines meet. */}
			<SidebarHeader className="border-sidebar-border h-14 shrink-0 justify-center border-b py-0">
				<Link
					href="/dashboard"
					onClick={closeMobileSidebarOnSelect}
					className="flex items-center gap-2.5 rounded-md px-2 py-1.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
				>
					<Image
						src="/brand/boq.png"
						alt="Bureau of Quarantine seal"
						width={480}
						height={403}
						priority
						className="h-9 w-auto shrink-0 object-contain group-data-[collapsible=icon]:h-7"
					/>
					<div className="min-w-0 group-data-[collapsible=icon]:hidden">
						<p className="truncate text-sm font-extrabold">QSPS</p>
						<p className="text-sidebar-foreground/70 truncate text-xs">Bureau of Quarantine</p>
					</div>
				</Link>
			</SidebarHeader>
			<SidebarContent>
				{access.status === "error" ? (
					<SidebarGroup className="group-data-[collapsible=icon]:hidden">
						<div className="border-border bg-muted/40 rounded-md border p-2">
							<p className="text-xs font-medium">Could not load your menu</p>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								className="mt-2 h-7 px-2 text-xs"
								onClick={() => router.refresh()}
							>
								<HugeiconsIcon
									icon={ArrowReloadHorizontalIcon}
									strokeWidth={2}
									className="size-3.5"
								/>
								Retry
							</Button>
						</div>
					</SidebarGroup>
				) : null}
				<SidebarGroup>
					<SidebarGroupLabel>Navigation</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{mainItems.map(item => (
								<SidebarMenuItem key={item.href}>
									<SidebarMenuButton
										render={<Link href={item.href} onClick={closeMobileSidebarOnSelect} />}
										isActive={item.href === activeHref}
										tooltip={item.label}
									>
										<HugeiconsIcon icon={item.icon} strokeWidth={2} />
										<span>{item.label}</span>
									</SidebarMenuButton>
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
				{adminItems.length > 0 ? (
					<Collapsible open={adminOpen} onOpenChange={onAdminOpenChange}>
						<SidebarGroup>
							<SidebarGroupLabel
								render={
									<CollapsibleTrigger
										className={cn(
											"hover:bg-sidebar-accent hover:text-sidebar-accent-foreground w-full justify-between",
											isAdminActive && "text-sidebar-accent-foreground"
										)}
									/>
								}
							>
								<span>Administration</span>
								<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="ml-auto size-4" />
							</SidebarGroupLabel>
							<CollapsibleContent>
								<SidebarGroupContent>
									<SidebarMenu>
										{adminItems.map(item => (
											<SidebarMenuItem key={item.href}>
												<SidebarMenuButton
													render={<Link href={item.href} onClick={closeMobileSidebarOnSelect} />}
													isActive={item.href === activeHref}
													tooltip={item.label}
												>
													<HugeiconsIcon icon={item.icon} strokeWidth={2} />
													<span>{item.label}</span>
												</SidebarMenuButton>
											</SidebarMenuItem>
										))}
									</SidebarMenu>
								</SidebarGroupContent>
							</CollapsibleContent>
						</SidebarGroup>
					</Collapsible>
				) : null}
			</SidebarContent>
			<SidebarFooter>
				<SidebarMenu>
					<SidebarMenuItem>
						<DropdownMenu>
							<DropdownMenuTrigger render={<SidebarMenuButton size="lg" tooltip={displayName} />}>
								<Avatar size="sm">
									{user.image ? <AvatarImage src={user.image} alt={displayName} /> : null}
									<AvatarFallback>{getInitials(user)}</AvatarFallback>
								</Avatar>
								<div className="min-w-0 flex-1 text-left">
									<p className="truncate text-sm font-medium">{displayName}</p>
									<p className="text-sidebar-foreground/70 truncate text-xs">{user.email}</p>
								</div>
								<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="ml-auto size-4" />
							</DropdownMenuTrigger>
							<DropdownMenuContent side="top" align="start" className="w-56">
								<DropdownMenuGroup>
									<DropdownMenuLabel>
										<span className="block truncate">{displayName}</span>
										<span className="text-muted-foreground block truncate font-normal">
											{user.email}
										</span>
									</DropdownMenuLabel>
								</DropdownMenuGroup>
								<DropdownMenuSeparator />
								<DropdownMenuItem
									render={<Link href="/account" onClick={closeMobileSidebarOnSelect} />}
								>
									<HugeiconsIcon icon={AccountSetting01Icon} strokeWidth={2} />
									Profile
								</DropdownMenuItem>
								<DropdownMenuItem
									render={<Link href="/settings/security" onClick={closeMobileSidebarOnSelect} />}
								>
									<HugeiconsIcon icon={SecurityCheckIcon} strokeWidth={2} />
									Security
								</DropdownMenuItem>
								<DropdownMenuItem
									variant="destructive"
									disabled={signOut.isPending}
									onClick={() => signOut.mutate()}
								>
									<HugeiconsIcon icon={Logout01Icon} strokeWidth={2} />
									{signOut.isPending ? "Signing out..." : "Sign out"}
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	)
}
