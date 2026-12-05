"use client"

import Link from "next/link"
import { SmartPhone01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DEMO_SMS_LABEL } from "@repo/contracts"

import {
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "@/core/components/ui/sidebar"
import { canAccess, type AccessProfile } from "@/features/dashboard/lib/access"
import { useDemoSmsAvailableQuery } from "@/features/demo-sms/api/demo-sms.hooks"

export const DEMO_SMS_HREF = "/demo-sms"

/**
 * RON-289: a separate sidebar block for demo tools. Shown only to holders of
 * users.roles:manage, and only when the backend runs in demo mode.
 */
export function DemoSmsNav({
	access,
	pathname,
	onSelect,
}: {
	access: AccessProfile
	pathname: string
	onSelect: () => void
}) {
	const allowed = canAccess(access, { requiredPermission: "users.roles:manage" })
	const available = useDemoSmsAvailableQuery(allowed)
	if (!allowed || available.data !== true) return null

	return (
		<SidebarGroup>
			<SidebarGroupLabel>{DEMO_SMS_LABEL}</SidebarGroupLabel>
			<SidebarGroupContent>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton
							render={<Link href={DEMO_SMS_HREF} onClick={onSelect} />}
							isActive={pathname === DEMO_SMS_HREF}
							tooltip="Demo SMS inbox"
						>
							<HugeiconsIcon icon={SmartPhone01Icon} strokeWidth={2} />
							<span>Demo SMS inbox</span>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarGroupContent>
		</SidebarGroup>
	)
}
