import { Injectable, type OnModuleInit } from "@nestjs/common"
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
import { ChangeApprovalService } from "@/common/change-approval/change-approval.service"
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

/** A saved Service, with the id of a fee change waiting for approval, if any (ADM-10). */
export type ServiceSaveResult = Service & { pendingChangeRequestId: number | null }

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
export class ServicesService implements OnModuleInit {
	constructor(
		private readonly auditService: AuditService,
		private readonly changeApproval: ChangeApprovalService
	) {}

	/** ADM-10: how an approved fee change is applied. */
	onModuleInit(): void {
		this.changeApproval.register("service_fee", async (payload, tx, approverId) => {
			const serviceId = payload.serviceId
			const feeCentavos = payload.feeCentavos
			if (
				typeof serviceId !== "number" ||
				typeof feeCentavos !== "number" ||
				!Number.isInteger(feeCentavos) ||
				feeCentavos < 0
			) {
				throw new Error("A service fee change request has no valid service or fee")
			}
			await this.applyFee(tx, serviceId, feeCentavos, approverId)
		})
	}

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

	/**
	 * Change a Service. ADM-10: a fee change is a major change. While approval
	 * is on for service fees, the other fields are saved now and the fee is
	 * held for approval; the fee stays as it was until then.
	 */
	async update(
		input: UpdateServiceRequest,
		actorId: string | null,
		scope: ResolvedScope = NATIONWIDE_SCOPE
	): Promise<ServiceSaveResult> {
		const held = await this.feeToHold(input, actorId, scope)
		if (!held) return { ...(await this.save(input, actorId, scope)), pendingChangeRequestId: null }

		const otherFields = Object.entries(input).some(
			([field, value]) => field !== "id" && field !== "feeCentavos" && value !== undefined
		)
		const saved = otherFields
			? await this.save({ ...input, feeCentavos: undefined }, actorId, scope)
			: await this.read(input.id)
		const pendingChangeRequestId = await this.changeApproval.submit(
			"service_fee",
			{
				targetId: String(saved.id),
				targetLabel: `${saved.name} (${saved.code})`,
				payload: { serviceId: saved.id, feeCentavos: held.feeCentavos },
				oldValue: { feeCentavos: saved.feeCentavos },
				newValue: { feeCentavos: held.feeCentavos },
			},
			actorId
		)
		if (pendingChangeRequestId !== null) return { ...saved, pendingChangeRequestId }

		// Approval was switched off in the meantime: save the fee now, as before.
		const withFee = await this.save({ id: input.id, feeCentavos: held.feeCentavos }, actorId, scope)
		return { ...withFee, pendingChangeRequestId: null }
	}

	/**
	 * The fee to hold for approval, when this update changes it and approval is
	 * on for service fees. Checks Scope and that no fee change for the Service
	 * is already waiting first, so nothing is saved for a change that would be refused.
	 */
	private async feeToHold(
		input: UpdateServiceRequest,
		actorId: string | null,
		scope: ResolvedScope
	): Promise<{ feeCentavos: number } | null> {
		if (input.feeCentavos === undefined) return null
		if (!(await this.changeApproval.isRequired("service_fee"))) return null

		const [current] = await db.select().from(services).where(eq(services.id, input.id))
		if (!current || current.feeCentavos === input.feeCentavos) return null
		await this.requireServiceInScope(current, actorId, scope)
		await this.changeApproval.assertNoPending(
			"service_fee",
			String(current.id),
			`${current.name} (${current.code})`
		)
		return { feeCentavos: input.feeCentavos }
	}

	private async read(id: number): Promise<Service> {
		const [row] = await db
			.select({ service: services, category: serviceCategories })
			.from(services)
			.innerJoin(serviceCategories, eq(services.serviceCategoryId, serviceCategories.id))
			.where(eq(services.id, id))
		if (!row) {
			throw new ORPCError("NOT_FOUND", { message: `Service "${id}" was not found` })
		}
		return serviceResponse(row.service, row.category)
	}

	/** ADM-10: apply an approved fee inside the approval's transaction, audited like a direct change. */
	private async applyFee(
		tx: DbTx,
		serviceId: number,
		feeCentavos: number,
		actorId: string
	): Promise<void> {
		const [current] = await tx
			.select()
			.from(services)
			.where(eq(services.id, serviceId))
			.for("update")
		if (!current) {
			throw new ORPCError("NOT_FOUND", { message: `Service "${serviceId}" was not found` })
		}
		const [updated] = await tx
			.update(services)
			.set({ feeCentavos, updatedAt: new Date() })
			.where(eq(services.id, serviceId))
			.returning()
		if (!updated) {
			throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Service could not be updated" })
		}
		await this.auditService.record(
			{
				domain: AUDIT_DOMAIN_SERVICES,
				action: "service.fee.update",
				actorId,
				targetType: "service",
				targetId: String(serviceId),
				oldValue: this.auditValue(current),
				newValue: this.auditValue(updated),
			},
			tx
		)
	}

	private async save(
		input: UpdateServiceRequest,
		actorId: string | null,
		scope: ResolvedScope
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
