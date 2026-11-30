import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, asc, eq, ne } from "drizzle-orm"

import type {
	CreateServiceInput,
	Service,
	ServiceCategory,
	UpdateServiceRequest,
} from "@repo/contracts"
import { serviceCategories, services } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { denyOutsideScope } from "@/common/scope/scope-denial"
import {
	inScope,
	NATIONWIDE_SCOPE,
	scopeCondition,
	type ResolvedScope,
} from "@/common/scope/scope-match"
import type {
	DbTx,
	LegacyImportOutcome,
	LegacyServiceInput,
} from "@/modules/v1/migration/import-rules"

const AUDIT_DOMAIN_SERVICES = "services"

type ServiceRow = typeof services.$inferSelect
type CategoryRow = typeof serviceCategories.$inferSelect

function serviceResponse(service: ServiceRow, category: CategoryRow): Service {
	return {
		id: service.id,
		serviceCategoryId: service.serviceCategoryId,
		categoryCode: category.code,
		categoryName: category.name,
		code: service.code,
		name: service.name,
		feeCentavos: service.feeCentavos,
		requiresApproval: service.requiresApproval,
		documentType: service.documentType,
		autoIssue: service.autoIssue,
		isActive: service.isActive,
		createdAt: service.createdAt,
		updatedAt: service.updatedAt,
	}
}

/**
 * Service catalog (ADM-5). Fees are integer centavos and apply to new Bookings
 * only; every change is audited with old and new values in the same transaction.
 */
@Injectable()
export class ServicesService {
	constructor(private readonly auditService: AuditService) {}

	async listCategories(): Promise<ServiceCategory[]> {
		return db.select().from(serviceCategories).orderBy(asc(serviceCategories.name))
	}

	/** Staff list. ADM-2: limited to the Service Categories in the caller's Scope. */
	async list(scope: ResolvedScope = NATIONWIDE_SCOPE): Promise<Service[]> {
		const rows = await db
			.select({ service: services, category: serviceCategories })
			.from(services)
			.innerJoin(serviceCategories, eq(services.serviceCategoryId, serviceCategories.id))
			.where(scopeCondition(scope, { serviceCategoryId: services.serviceCategoryId }))
			.orderBy(asc(serviceCategories.name), asc(services.name))
		return rows.map(({ service, category }) => serviceResponse(service, category))
	}

	async listAvailable(): Promise<Service[]> {
		const rows = await db
			.select({ service: services, category: serviceCategories })
			.from(services)
			.innerJoin(serviceCategories, eq(services.serviceCategoryId, serviceCategories.id))
			.where(eq(services.isActive, true))
			.orderBy(asc(serviceCategories.name), asc(services.name))
		return rows.map(({ service, category }) => serviceResponse(service, category))
	}

	async create(
		input: CreateServiceInput,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<Service> {
		return db.transaction(async tx => {
			const [category] = await tx
				.select()
				.from(serviceCategories)
				.where(eq(serviceCategories.id, input.serviceCategoryId))
			if (!category) {
				throw new ORPCError("NOT_FOUND", {
					message: `Service category "${input.serviceCategoryId}" was not found`,
				})
			}
			await this.requireCategoryInScope(category.id, actorId, scope)

			const [sameCode] = await tx
				.select({ id: services.id })
				.from(services)
				.where(eq(services.code, input.code))
				.limit(1)
			if (sameCode) {
				throw new ORPCError("CONFLICT", {
					message: `Service code "${input.code}" is already in use`,
				})
			}

			const [service] = await tx
				.insert(services)
				.values({
					serviceCategoryId: input.serviceCategoryId,
					code: input.code,
					name: input.name,
					feeCentavos: input.feeCentavos,
					requiresApproval: input.requiresApproval,
					documentType: input.documentType ?? null,
					autoIssue: input.autoIssue ?? true,
					isActive: true,
				})
				.onConflictDoNothing()
				.returning()
			if (!service) {
				throw new ORPCError("CONFLICT", {
					message: `A service named "${input.name}" already exists in this category`,
				})
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_SERVICES,
					action: "service.create",
					actorId,
					targetType: "service",
					targetId: String(service.id),
					oldValue: null,
					newValue: this.auditValue(service),
				},
				tx
			)
			return serviceResponse(service, category)
		})
	}

	async update(
		input: UpdateServiceRequest,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<Service> {
		return db.transaction(async tx => {
			const [current] = await tx.select().from(services).where(eq(services.id, input.id))
			if (!current) {
				throw new ORPCError("NOT_FOUND", { message: `Service "${input.id}" was not found` })
			}
			await this.requireServiceInScope(current, actorId, scope)

			const serviceCategoryId = input.serviceCategoryId ?? current.serviceCategoryId
			const [category] = await tx
				.select()
				.from(serviceCategories)
				.where(eq(serviceCategories.id, serviceCategoryId))
			if (!category) {
				throw new ORPCError("NOT_FOUND", {
					message: `Service category "${serviceCategoryId}" was not found`,
				})
			}
			// Moving a service to another category needs that category in Scope too.
			await this.requireCategoryInScope(category.id, actorId, scope)

			const name = input.name ?? current.name
			const [duplicate] = await tx
				.select({ id: services.id })
				.from(services)
				.where(
					and(
						eq(services.serviceCategoryId, serviceCategoryId),
						eq(services.name, name),
						ne(services.id, current.id)
					)
				)
				.limit(1)
			if (duplicate) {
				throw new ORPCError("CONFLICT", {
					message: `A service named "${name}" already exists in this category`,
				})
			}

			const [updated] = await tx
				.update(services)
				.set({
					serviceCategoryId,
					name,
					feeCentavos: input.feeCentavos ?? current.feeCentavos,
					requiresApproval: input.requiresApproval ?? current.requiresApproval,
					// undefined = leave as is; null = clear it.
					documentType:
						input.documentType === undefined ? current.documentType : input.documentType,
					autoIssue: input.autoIssue ?? current.autoIssue,
					updatedAt: new Date(),
				})
				.where(eq(services.id, current.id))
				.returning()
			if (!updated) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Service could not be updated" })
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_SERVICES,
					action:
						updated.feeCentavos !== current.feeCentavos ? "service.fee.update" : "service.update",
					actorId,
					targetType: "service",
					targetId: String(current.id),
					oldValue: this.auditValue(current),
					newValue: this.auditValue(updated),
				},
				tx
			)
			return serviceResponse(updated, category)
		})
	}

	async setActive(
		input: { id: number; isActive: boolean },
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<Service> {
		return db.transaction(async tx => {
			const [current] = await tx.select().from(services).where(eq(services.id, input.id))
			if (!current) {
				throw new ORPCError("NOT_FOUND", { message: `Service "${input.id}" was not found` })
			}
			await this.requireServiceInScope(current, actorId, scope)

			const [category] = await tx
				.select()
				.from(serviceCategories)
				.where(eq(serviceCategories.id, current.serviceCategoryId))
			if (!category) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: "Service category could not be loaded",
				})
			}

			const [updated] = await tx
				.update(services)
				.set({ isActive: input.isActive, updatedAt: new Date() })
				.where(eq(services.id, current.id))
				.returning()
			if (!updated) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", {
					message: "Service status could not be updated",
				})
			}

			await this.auditService.record(
				{
					domain: AUDIT_DOMAIN_SERVICES,
					action: input.isActive ? "service.enable" : "service.disable",
					actorId,
					targetType: "service",
					targetId: String(current.id),
					oldValue: this.auditValue(current),
					newValue: this.auditValue(updated),
				},
				tx
			)
			return serviceResponse(updated, category)
		})
	}

	/**
	 * MIG-1: writes one legacy Service inside the import job's transaction,
	 * matched on legacy_id; one already imported is left unchanged. Throws
	 * CONFLICT when the code, or the name in its category, is taken.
	 */
	async importLegacy(
		tx: DbTx,
		input: LegacyServiceInput,
		actorId: string | null
	): Promise<LegacyImportOutcome> {
		const [existing] = await tx
			.select({ id: services.id })
			.from(services)
			.where(eq(services.legacyId, input.legacyId))
		if (existing) return { outcome: "skipped", targetId: String(existing.id) }

		const now = new Date()
		const [service] = await tx
			.insert(services)
			.values({
				serviceCategoryId: input.serviceCategoryId,
				code: input.code,
				name: input.name,
				feeCentavos: input.feeCentavos,
				requiresApproval: input.requiresApproval,
				documentType: null,
				autoIssue: true,
				isActive: input.isActive,
				legacyId: input.legacyId,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoNothing()
			.returning()
		if (!service) {
			throw new ORPCError("CONFLICT", {
				message: `Service code "${input.code}" or the name "${input.name}" in its category is already in use`,
			})
		}

		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_SERVICES,
				action: "service.import",
				actorId,
				targetType: "service",
				targetId: String(service.id),
				oldValue: null,
				newValue: { ...this.auditValue(service), legacyId: input.legacyId },
			},
			tx
		)
		return { outcome: "imported", targetId: String(service.id) }
	}
	/** ADM-2: a service outside the caller's Scope answers like a missing one. */
	private async requireServiceInScope(
		service: ServiceRow,
		actorId: string | null,
		scope: ResolvedScope
	): Promise<void> {
		if (inScope(scope, { serviceCategoryId: service.serviceCategoryId })) return
		await denyOutsideScope(
			this.auditService,
			actorId,
			{ type: "service", id: service.id, notFoundMessage: `Service "${service.id}" was not found` },
			{ serviceCategoryId: service.serviceCategoryId }
		)
	}

	private async requireCategoryInScope(
		serviceCategoryId: number,
		actorId: string | null,
		scope: ResolvedScope
	): Promise<void> {
		if (inScope(scope, { serviceCategoryId })) return
		await denyOutsideScope(
			this.auditService,
			actorId,
			{
				type: "service_category",
				id: serviceCategoryId,
				notFoundMessage: `Service category "${serviceCategoryId}" was not found`,
			},
			{ serviceCategoryId }
		)
	}

	private auditValue(service: ServiceRow) {
		return {
			id: service.id,
			serviceCategoryId: service.serviceCategoryId,
			code: service.code,
			name: service.name,
			feeCentavos: service.feeCentavos,
			requiresApproval: service.requiresApproval,
			documentType: service.documentType,
			autoIssue: service.autoIssue,
			isActive: service.isActive,
		}
	}
}
