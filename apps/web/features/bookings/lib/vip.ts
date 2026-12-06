import type { Service, VipLocationOption, VipSlot } from "@repo/contracts"

/** Same as MIN_VIP_JUSTIFICATION_LENGTH in @repo/contracts. */
export const MIN_JUSTIFICATION_LENGTH = 10

/** "3 places left", "1 place left", or that the VIP booking goes over capacity. */
export function vipSlotLabel(slot: Pick<VipSlot, "remaining" | "capacity" | "assignable">): string {
	if (!slot.assignable) return "Not available"
	if (slot.remaining > 0) {
		return `${slot.remaining} ${slot.remaining === 1 ? "place" : "places"} left`
	}
	return `Full (${slot.capacity}): the VIP booking goes over capacity`
}

/** "2 of 10 VIP bookings used", or that the day is at its limit. */
export function vipUsageLabel(usage: { used: number; dailyLimit: number }): string {
	if (usage.dailyLimit === 0) return "VIP bookings are turned off (daily limit 0)"
	if (usage.used >= usage.dailyLimit) {
		return `The VIP limit for this day is reached (${usage.used} of ${usage.dailyLimit})`
	}
	return `${usage.used} of ${usage.dailyLimit} VIP bookings used on this day`
}

/** Whether a VIP booking can be made on this day at this Location. */
export function vipDayHasRoom(usage: { used: number; dailyLimit: number }): boolean {
	return usage.used < usage.dailyLimit
}

/**
 * RON-302: the Services the caller's Scope allows at this Location. Without a
 * Location every in-scope Service is offered; the slot check still answers
 * `outsideScope` for a pair the Scope does not cover.
 */
export function vipServicesAt<T extends Pick<Service, "serviceCategoryId">>(
	services: readonly T[],
	location: Pick<VipLocationOption, "serviceCategoryIds"> | null
): T[] {
	const allowed = location?.serviceCategoryIds ?? null
	if (allowed === null) return [...services]
	return services.filter(service => allowed.includes(service.serviceCategoryId))
}
