"use client"

import Image from "next/image"
import Link from "next/link"
import { ArrowRight01Icon, UserGroupIcon, UserMultipleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useIsQueryLoading } from "@/services/tanstack-query/use-query-loading"
import { UnpaidBookingCard } from "@/features/bookings/components/unpaid-booking-card"
import { useChangeApproversQuery } from "@/features/change-approvals/api/change-requests.hooks"
import { CustomizableDashboard } from "@/features/dashboard/components/customizable-dashboard"
import { canAccess, type AccessProfile } from "@/features/dashboard/lib/access"
import { getAccessibleNavItems } from "@/features/dashboard/lib/nav-items"
import { ClientLocationPicker } from "@/features/locations/components/client-location-picker"
import { useRolesQuery, useUsersQuery } from "@/features/user-management/api/rbac.hooks"

interface DashboardOverviewProps {
	user: {
		name: string | null
		email: string
	}
	access: AccessProfile
}

export function DashboardOverview({ user, access }: DashboardOverviewProps) {
	const canReadUsers = canAccess(access, {
		requiredPermission: ["users.accounts:read", "users.accounts:manage"],
	})
	const canCreateOwnBookings = canAccess(access, {
		requiredPermission: "bookings.own:create",
	})
	const canManageRoles = canAccess(access, { requiredPermission: "users.roles:manage" })
	// BKG-2: the client's booking awaiting payment, with pay and cancel.
	const canReadOwnBookings = canAccess(access, { requiredPermission: "bookings.own:read" })
	// RON-254: approvers are warned while fewer than two exist.
	const canApproveChanges = canAccess(access, { requiredPermission: "settings.changes:approve" })
	const approvers = useChangeApproversQuery(canApproveChanges)

	// Ask only for what the caller may read: a refused request is a 403 and a
	// denied audit entry on every Dashboard visit (found in ADM-3 testing).
	const users = useUsersQuery({}, canReadUsers)
	const roles = useRolesQuery(canManageRoles)

	// The persisted-cache restore pins `fetchStatus` to `idle`, so raw
	// `isLoading` disagrees with the server render. See `useIsQueryLoading`.
	const isQueryLoading = useIsQueryLoading()

	const firstName = user.name?.trim().split(/\s+/)[0] || "there"
	const quickActions = getAccessibleNavItems(access).filter(item => item.href !== "/dashboard")

	return (
		<div className="flex w-full flex-col gap-6">
			{/* Welcome banner: navy, gold accent line, BOQ seal (UI-1). */}
			<header className="bg-navy text-navy-foreground relative overflow-hidden rounded-xl p-6 sm:p-8">
				<div
					aria-hidden
					className="bg-gold/10 pointer-events-none absolute -top-16 -right-16 size-56 rounded-full"
				/>
				<div className="relative flex flex-wrap items-center justify-between gap-6">
					<div className="min-w-0">
						<div className="bg-gold mb-3 h-1 w-12 rounded-full" />
						<h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
							Welcome back, {firstName}
						</h1>
						<p className="text-navy-foreground/75 mt-1 text-sm">
							{!canReadUsers && canCreateOwnBookings
								? "Book a quarantine service, then pay and track it here."
								: "Here is an overview of your workspace."}
						</p>
						{access.roles.length ? (
							<div className="mt-4 flex flex-wrap gap-1.5">
								{access.roles.map(role => (
									<span
										key={role}
										className="border-gold/40 text-gold rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide uppercase"
									>
										{role}
									</span>
								))}
							</div>
						) : null}
					</div>
					<Image
						src="/brand/boq.png"
						alt=""
						width={88}
						height={88}
						className="hidden size-20 shrink-0 rounded-full bg-white/95 p-1 sm:block"
					/>
				</div>
			</header>

			{canApproveChanges && approvers.data?.belowMinimum ? (
				<Alert variant="destructive">
					<AlertTitle>Change approvals need a second approver</AlertTitle>
					<AlertDescription>
						Only {approvers.data.approverCount} active{" "}
						{approvers.data.approverCount === 1 ? "account can" : "accounts can"} approve held
						changes, and nobody may approve their own. Add a second Super Admin (or give another
						account settings.changes:approve) so held changes can be approved. Changes already
						waiting can be approved once they exist.
					</AlertDescription>
				</Alert>
			) : null}

			{canCreateOwnBookings && canReadOwnBookings ? <UnpaidBookingCard /> : null}

			{canCreateOwnBookings ? <ClientLocationPicker /> : null}

			{canAccess(access, { requiredPermission: "reports.dashboard:read" }) ? (
				<CustomizableDashboard userKey={user.email} />
			) : null}

			{canReadUsers ? (
				<div className={canManageRoles ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
					<StatCard
						icon={UserGroupIcon}
						label="Users"
						value={users.data?.total}
						hint="Across all roles"
						isLoading={isQueryLoading(users)}
						isError={users.isError}
					/>
					{canManageRoles ? (
						<StatCard
							icon={UserMultipleIcon}
							label="Roles"
							value={roles.data?.length}
							hint="Defined in the workspace"
							isLoading={isQueryLoading(roles)}
							isError={roles.isError}
						/>
					) : null}
				</div>
			) : null}

			<Card>
				<CardHeader>
					<CardTitle>Quick actions</CardTitle>
					<CardDescription>Jump to a page you can access.</CardDescription>
				</CardHeader>
				<CardContent>
					{quickActions.length ? (
						<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
							{quickActions.map(item => (
								<Link
									key={item.href}
									href={item.href}
									className="group/action border-border hover:border-primary/40 hover:bg-primary/5 focus-visible:border-ring focus-visible:ring-ring/50 flex items-center gap-3 rounded-lg border p-3 transition-all outline-none hover:-translate-y-0.5 hover:shadow-sm focus-visible:ring-[3px] motion-reduce:hover:translate-y-0"
								>
									<div className="bg-primary/10 text-primary group-hover/action:bg-primary group-hover/action:text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors">
										<HugeiconsIcon icon={item.icon} strokeWidth={2} className="size-5" />
									</div>
									<span className="min-w-0 flex-1 truncate text-sm font-semibold">
										{item.label}
									</span>
									<HugeiconsIcon
										icon={ArrowRight01Icon}
										strokeWidth={2}
										className="text-muted-foreground group-hover/action:text-primary size-4 transition-transform group-hover/action:translate-x-0.5"
									/>
								</Link>
							))}
						</div>
					) : (
						<p className="text-muted-foreground text-sm">No pages available yet.</p>
					)}
				</CardContent>
			</Card>
		</div>
	)
}

interface StatCardProps {
	icon: IconSvgElement
	label: string
	value: number | undefined
	hint: string
	isLoading?: boolean
	isError?: boolean
}

function StatCard({ icon, label, value, hint, isLoading, isError }: StatCardProps) {
	return (
		<Card className="border-t-gold border-t-4">
			<CardHeader>
				<div className="flex items-center justify-between gap-2">
					<CardDescription className="text-xs font-semibold tracking-wide uppercase">
						{label}
					</CardDescription>
					<div className="bg-navy text-gold flex size-9 items-center justify-center rounded-lg">
						<HugeiconsIcon icon={icon} strokeWidth={2} className="size-4" />
					</div>
				</div>
				{isLoading ? (
					<Skeleton className="mt-1 h-9 w-16" />
				) : isError ? (
					<p className="text-destructive text-3xl font-bold tabular-nums">—</p>
				) : (
					<p className="text-3xl font-bold tabular-nums">{value ?? 0}</p>
				)}
			</CardHeader>
			<CardContent>
				<p className="text-muted-foreground text-xs">{isError ? "Failed to load" : hint}</p>
			</CardContent>
		</Card>
	)
}
