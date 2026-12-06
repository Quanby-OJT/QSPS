import type { Service } from "@repo/contracts"
import type { serviceCategories, services } from "@repo/db/schema"

export type ServiceRow = typeof services.$inferSelect
export type CategoryRow = typeof serviceCategories.$inferSelect

/** A Service row and its category as the API answers them (ADM-5). */
export function serviceResponse(service: ServiceRow, category: CategoryRow): Service {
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
