import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, eq, exists, or } from "drizzle-orm"

import {
	ADMIN_ROLE,
	DASHBOARD_COMPONENT_IDS,
	DEFAULT_DASHBOARD_COMPONENTS,
	type DashboardComponentId,
} from "@repo/contracts"
import { dashboardLayouts, permissions, rolePermissions, roles, userRoles } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"

const componentIds = new Set<string>(DASHBOARD_COMPONENT_IDS)

function knownComponents(components: string[]): DashboardComponentId[] {
	return [...new Set(components)].filter((component): component is DashboardComponentId =>
		componentIds.has(component)
	)
}

/** RPT-6: only a role that can read the dashboard can have a default layout. */
const DASHBOARD_PERMISSION = "reports.dashboard:read"

function holdsDashboardPermission(roleId: typeof roles.id) {
	return exists(
		db
			.select({ roleId: rolePermissions.roleId })
			.from(rolePermissions)
			.innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
			.where(and(eq(rolePermissions.roleId, roleId), eq(permissions.name, DASHBOARD_PERMISSION)))
	)
}

/** Super Admin holds every permission without rows (ADMIN_ROLE), as in RbacService. */
function canSeeDashboard(roleId: typeof roles.id) {
	return or(eq(roles.name, ADMIN_ROLE), holdsDashboardPermission(roleId))
}

@Injectable()
export class DashboardLayoutsService {
	constructor(private readonly audit: AuditService) {}

	async get(userId: string) {
		const [personal] = await db
			.select({ components: dashboardLayouts.components })
			.from(dashboardLayouts)
			.where(eq(dashboardLayouts.userId, userId))
			.limit(1)

		if (personal) {
			return {
				source: "personal" as const,
				components: knownComponents(personal.components),
			}
		}

		const [roleDefault] = await db
			.select({ components: dashboardLayouts.components })
			.from(userRoles)
			.innerJoin(dashboardLayouts, eq(dashboardLayouts.roleId, userRoles.roleId))
			.where(eq(userRoles.userId, userId))
			.orderBy(asc(userRoles.roleId))
			.limit(1)

		if (roleDefault) {
			return {
				source: "role" as const,
				components: knownComponents(roleDefault.components),
			}
		}

		return {
			source: "built-in" as const,
			components: [...DEFAULT_DASHBOARD_COMPONENTS],
		}
	}

	async savePersonal(userId: string, components: DashboardComponentId[]) {
		await db.transaction(async tx => {
			await tx
				.insert(dashboardLayouts)
				.values({ userId, components })
				.onConflictDoUpdate({
					target: dashboardLayouts.userId,
					set: { components, updatedAt: new Date() },
				})

			await this.audit.record(
				{
					domain: "reports",
					action: "dashboard_layout.personal.save",
					actorId: userId,
					targetType: "dashboard_layout_user",
					targetId: userId,
					newValue: { components },
				},
				tx
			)
		})

		return { source: "personal" as const, components }
	}

	async listRoleDefaults() {
		const rows = await db
			.select({
				roleId: roles.id,
				roleName: roles.name,
				components: dashboardLayouts.components,
			})
			.from(roles)
			.leftJoin(dashboardLayouts, eq(dashboardLayouts.roleId, roles.id))
			.where(canSeeDashboard(roles.id))
			.orderBy(asc(roles.name), asc(roles.id))

		return rows.map(row => ({
			...row,
			components: row.components === null ? null : knownComponents(row.components),
		}))
	}

	async saveRoleDefault(actorId: string, roleId: number, components: DashboardComponentId[]) {
		await db.transaction(async tx => {
			const [role] = await tx
				.select({ id: roles.id })
				.from(roles)
				.where(and(eq(roles.id, roleId), canSeeDashboard(roles.id)))
			if (!role)
				throw new ORPCError("NOT_FOUND", {
					message: "Role not found, or it cannot read the dashboard",
				})

			await tx
				.insert(dashboardLayouts)
				.values({ roleId, components })
				.onConflictDoUpdate({
					target: dashboardLayouts.roleId,
					set: { components, updatedAt: new Date() },
				})

			await this.audit.record(
				{
					domain: "reports",
					action: "dashboard_layout.role_default.save",
					actorId,
					targetType: "role",
					targetId: String(roleId),
					newValue: { components },
				},
				tx
			)
		})

		return { source: "role" as const, components }
	}
}
