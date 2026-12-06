"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { DEFAULT_DASHBOARD_COMPONENTS, type DashboardComponentId } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useHydrated } from "@/core/hooks/use-hydrated"

import {
	DASHBOARD_REPORTS_KEY,
	getRoleDashboardDefaults,
	saveRoleDashboardDefault,
	type RoleDashboardDefault,
} from "../api/dashboard-reports"
import { DashboardComponentEditor } from "./dashboard-component-editor"

const roleKey = [DASHBOARD_REPORTS_KEY, "role-defaults"] as const

function RoleEditor({ role }: { role: RoleDashboardDefault }) {
	const queryClient = useQueryClient()
	const [draft, setDraft] = useState<DashboardComponentId[] | null>(null)
	const components = draft ?? role.components ?? [...DEFAULT_DASHBOARD_COMPONENTS]

	const save = useMutation({
		mutationFn: (next: DashboardComponentId[]) => saveRoleDashboardDefault(role.roleId, next),
		onSuccess: result => {
			queryClient.setQueryData<RoleDashboardDefault[]>(roleKey, current =>
				current?.map(row =>
					row.roleId === role.roleId ? { ...row, components: result.components } : row
				)
			)
			void queryClient.invalidateQueries({ queryKey: [DASHBOARD_REPORTS_KEY, "layout"] })
			setDraft(null)
		},
	})

	return (
		<div className="space-y-3">
			<p className="text-muted-foreground text-sm">
				{role.components === null
					? "This role has no saved default."
					: "This role has a saved default."}
			</p>
			<DashboardComponentEditor
				components={components}
				onChange={next => {
					save.reset()
					setDraft(next)
				}}
				disabled={save.isPending}
			/>
			{save.error && <p role="alert">{save.error.message}</p>}
			{save.isSuccess && <p role="status">Role default saved.</p>}
			<Button
				type="button"
				disabled={save.isPending || (draft === null && role.components !== null)}
				onClick={() => save.mutate(components)}
			>
				Save role default
			</Button>
		</div>
	)
}

export function RoleDashboardDefaults() {
	const hydrated = useHydrated()
	const [roleId, setRoleId] = useState("")
	const roles = useQuery({
		queryKey: roleKey,
		queryFn: getRoleDashboardDefaults,
		enabled: hydrated,
		retry: false,
	})
	const role = roles.data?.find(row => String(row.roleId) === roleId)

	return (
		<Card>
			<CardHeader>
				<CardTitle>Dashboard defaults by role</CardTitle>
				<CardDescription>
					A role default applies until a staff member saves a personal layout.
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				{!hydrated || roles.isPending ? (
					<Skeleton className="h-9 w-full" aria-label="Loading roles" />
				) : roles.error ? (
					<p role="alert">{roles.error.message}</p>
				) : (
					<>
						<label className="flex max-w-sm flex-col gap-1 text-sm">
							Role
							<select
								className="border-input bg-background h-9 rounded-md border px-3"
								value={roleId}
								onChange={event => setRoleId(event.target.value)}
							>
								<option value="">Select a role</option>
								{roles.data?.map(row => (
									<option key={row.roleId} value={row.roleId}>
										{row.roleName}
									</option>
								))}
							</select>
						</label>
						{role && <RoleEditor key={role.roleId} role={role} />}
					</>
				)}
			</CardContent>
		</Card>
	)
}
