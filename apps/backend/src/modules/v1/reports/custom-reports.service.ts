import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, eq, exists, inArray, or, sql } from "drizzle-orm"

import type {
	CustomReportCatalog,
	CustomReportExport,
	CustomReportPreview,
	CustomReportRun,
	CustomReportSave,
	CustomReportSummary,
} from "@repo/contracts"
import {
	permissions,
	reportDefinitions,
	rolePermissions,
	roles,
	serviceCategories,
	userRoles,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { ExportService } from "@/common/export/export.service"
import { inScope, type ResolvedScope } from "@/common/scope/scope-match"

import { customReportFields } from "./custom-report-fields"
import { queryCustomReport, resolveCustomReport } from "./custom-report-query"

const pageSize = 50

@Injectable()
export class CustomReportsService {
	constructor(
		private readonly exporter: ExportService,
		private readonly audit: AuditService
	) {}

	async catalog(scope: ResolvedScope): Promise<CustomReportCatalog> {
		const categories = await db
			.select({ id: serviceCategories.id, name: serviceCategories.name })
			.from(serviceCategories)
			.where(this.categoryCondition(scope))
			.orderBy(asc(serviceCategories.name))
		const shareableRoles = await db
			.select({ id: roles.id, name: roles.name })
			.from(roles)
			.where(this.shareableRole())
			.orderBy(asc(roles.name))
		return { categories, roles: shareableRoles }
	}

	async fields(categoryId: number, scope: ResolvedScope) {
		this.requireCategory(categoryId, scope)
		return [...(await customReportFields(categoryId)).values()].map(
			({ key, label, source, kind, groupable }) => ({
				key,
				label,
				source,
				kind,
				groupable,
			})
		)
	}

	async list(actorId: string, scope: ResolvedScope): Promise<CustomReportSummary[]> {
		const rows = await this.visibleDefinitions(actorId, scope).orderBy(
			asc(reportDefinitions.name),
			asc(reportDefinitions.id)
		)
		return rows.map(({ id, name, categoryId, sharedRoleId, sharedRoleName, isStarter }) => ({
			id,
			name,
			categoryId,
			sharedRoleId,
			sharedRoleName,
			isStarter,
		}))
	}

	async save(
		input: CustomReportSave,
		actorId: string,
		scope: ResolvedScope
	): Promise<CustomReportSummary> {
		this.requireCategory(input.categoryId, scope)
		const [category] = await db
			.select({ id: serviceCategories.id })
			.from(serviceCategories)
			.where(eq(serviceCategories.id, input.categoryId))
		if (!category)
			throw new ORPCError("BAD_REQUEST", { message: "Choose an existing service category." })
		resolveCustomReport(input.definition, await customReportFields(input.categoryId))
		const roleId = input.sharedRoleId
		return db.transaction(async tx => {
			const [role] =
				roleId === null
					? []
					: await tx
							.select({ name: roles.name })
							.from(roles)
							.where(and(eq(roles.id, roleId), this.shareableRole()))
			if (roleId !== null && !role)
				throw new ORPCError("BAD_REQUEST", {
					message: "Choose a role with access to operations reports.",
				})
			const [saved] = await tx
				.insert(reportDefinitions)
				.values({
					name: input.name,
					serviceCategoryId: input.categoryId,
					createdBy: actorId,
					sharedRoleId: roleId,
					definition: input.definition,
				})
				.returning({ id: reportDefinitions.id })
			if (!saved) throw new ORPCError("INTERNAL_SERVER_ERROR")
			await this.audit.record(
				{
					domain: "reports",
					action: "custom.save",
					targetType: "report_definition",
					targetId: String(saved.id),
					actorId,
					newValue: { serviceCategoryId: input.categoryId, sharedRoleId: roleId },
				},
				tx
			)
			return {
				id: saved.id,
				name: input.name,
				categoryId: input.categoryId,
				sharedRoleId: roleId,
				sharedRoleName: role?.name ?? null,
				isStarter: false,
			}
		})
	}

	preview(input: CustomReportPreview, scope: ResolvedScope) {
		this.requireCategory(input.categoryId, scope)
		return queryCustomReport(input, scope, input.page, pageSize)
	}

	async run(input: CustomReportRun, actorId: string, scope: ResolvedScope) {
		const saved = await this.find(input.reportId, actorId, scope)
		return queryCustomReport(
			{ ...input, categoryId: saved.categoryId, definition: saved.definition },
			scope,
			input.page,
			pageSize
		)
	}

	async export(input: CustomReportExport, actorId: string, scope: ResolvedScope) {
		const saved = await this.find(input.reportId, actorId, scope)
		const [actor] = await db.select({ name: users.name }).from(users).where(eq(users.id, actorId))
		if (!actor) throw new ORPCError("UNAUTHORIZED")
		const result = await queryCustomReport(
			{ ...input, categoryId: saved.categoryId, definition: saved.definition },
			scope
		)
		const header = [
			"Bureau of Quarantine | QSPS",
			saved.name,
			`Period: ${input.dateFrom} to ${input.dateTo} (Asia/Manila)`,
			`Run by: ${actor.name}`,
		]
		const exported = await this.exporter.exportTable({
			format: input.format,
			fileBaseName: `qsps-custom-report-${saved.id}-${input.dateFrom}_${input.dateTo}`,
			title: saved.name,
			header,
			columns: result.columns.map((label, i) => ({ key: String(i), header: label })),
			rows: result.rows.map(row => Object.fromEntries(row.map((value, i) => [String(i), value]))),
		})
		await this.audit.record({
			domain: "reports",
			action: "custom.export",
			targetType: "report_definition",
			targetId: String(saved.id),
			actorId,
			newValue: {
				dateFrom: input.dateFrom,
				dateTo: input.dateTo,
				format: input.format,
				rowCount: result.rows.length,
			},
		})
		return {
			fileName: exported.fileName,
			mimeType: exported.mimeType,
			contentBase64: exported.buffer.toString("base64"),
		}
	}

	private requireCategory(categoryId: number, scope: ResolvedScope) {
		if (!inScope(scope, { serviceCategoryId: categoryId })) {
			throw new ORPCError("NOT_FOUND", { message: "Service category is unavailable." })
		}
	}

	private categoryCondition(
		scope: ResolvedScope,
		column = serviceCategories.id as
			| typeof serviceCategories.id
			| typeof reportDefinitions.serviceCategoryId
	) {
		if (scope.nationwide || scope.entries.some(entry => entry.serviceCategoryId === null))
			return undefined
		const ids = scope.entries.flatMap(entry =>
			entry.serviceCategoryId === null ? [] : [entry.serviceCategoryId]
		)
		return ids.length ? inArray(column, ids) : sql`false`
	}

	private shareableRole() {
		return or(
			eq(roles.name, "Super Admin"),
			exists(
				db
					.select({ id: permissions.id })
					.from(rolePermissions)
					.innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
					.where(
						and(
							eq(rolePermissions.roleId, roles.id),
							eq(permissions.name, "reports.operations:read")
						)
					)
			)
		)
	}

	private visibleDefinitions(actorId: string, scope: ResolvedScope, id?: number) {
		return db
			.select({
				id: reportDefinitions.id,
				name: reportDefinitions.name,
				categoryId: reportDefinitions.serviceCategoryId,
				definition: reportDefinitions.definition,
				sharedRoleId: reportDefinitions.sharedRoleId,
				sharedRoleName: roles.name,
				isStarter: reportDefinitions.isStarter,
			})
			.from(reportDefinitions)
			.leftJoin(roles, eq(roles.id, reportDefinitions.sharedRoleId))
			.where(
				and(
					id === undefined ? undefined : eq(reportDefinitions.id, id),
					this.categoryCondition(scope, reportDefinitions.serviceCategoryId),
					or(
						eq(reportDefinitions.isStarter, true),
						eq(reportDefinitions.createdBy, actorId),
						exists(
							db
								.select({ id: userRoles.roleId })
								.from(userRoles)
								.where(
									and(
										eq(userRoles.userId, actorId),
										eq(userRoles.roleId, reportDefinitions.sharedRoleId)
									)
								)
						)
					)
				)
			)
	}

	private async find(id: number, actorId: string, scope: ResolvedScope) {
		const [report] = await this.visibleDefinitions(actorId, scope, id).limit(1)
		if (!report) throw new ORPCError("NOT_FOUND", { message: "Report is unavailable." })
		return report
	}
}
