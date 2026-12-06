import type {
	DashboardComponentId,
	DashboardWidgetQuery,
	DashboardWidgetResponse,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const api = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}/reports/dashboard`

export const DASHBOARD_REPORTS_KEY = "dashboard-reports"

export type DashboardLayout = {
	source: "personal" | "role" | "built-in"
	components: DashboardComponentId[]
}

export type RoleDashboardDefault = {
	roleId: number
	roleName: string
	components: DashboardComponentId[] | null
}

async function request<T>(path: string, body?: object): Promise<T> {
	const response = await fetch(`${api}${path}`, {
		credentials: "include",
		cache: "no-store",
		...(body === undefined
			? {}
			: {
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}),
	})

	if (!response.ok) {
		throw new ApiError(
			response.status,
			response.status === 403
				? "You do not have permission to access this dashboard feature."
				: `The dashboard request failed (${response.status}).`
		)
	}
	return response.json() as Promise<T>
}

export function getDashboardLayout() {
	return request<DashboardLayout>("/layout")
}

export function saveDashboardLayout(components: DashboardComponentId[]) {
	return request<DashboardLayout>("/layout", { components })
}

export function getDashboardWidgets(input: DashboardWidgetQuery) {
	const params = new URLSearchParams({
		period: input.period,
		date: input.date,
		components: input.components.join(","),
	})
	return request<DashboardWidgetResponse>(`/widgets?${params}`)
}

export function getRoleDashboardDefaults() {
	return request<RoleDashboardDefault[]>("/role-defaults")
}

export function saveRoleDashboardDefault(roleId: number, components: DashboardComponentId[]) {
	return request<DashboardLayout>("/role-defaults", { roleId, components })
}
