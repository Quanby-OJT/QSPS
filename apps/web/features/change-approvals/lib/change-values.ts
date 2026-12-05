/**
 * ADM-10: the before and after values of a change request as readable lines.
 * Money is stored in centavos, so `*Centavos` fields are shown in pesos;
 * basis points are shown as a percentage.
 */

const PESOS = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })

const FIELD_LABELS: Record<string, string> = {
	feeCentavos: "Fee",
	value: "Value",
	isDefault: "Default value",
	permissions: "Permissions",
	granted: "Granted",
	revoked: "Revoked",
	name: "Name",
	providerCode: "Provider",
	convenienceFeeCentavos: "Convenience fee (fixed)",
	convenienceFeeBps: "Convenience fee (percent)",
	isEnabled: "Enabled",
	// RON-253: an approval switch change.
	required: "Approval needed",
}

export interface ChangeValueLine {
	field: string
	label: string
	text: string
}

export function formatChangeField(field: string, value: unknown): string {
	if (value === null || value === undefined) return "None"
	if (typeof value === "boolean") return value ? "Yes" : "No"
	if (typeof value === "number" && field.endsWith("Centavos")) return PESOS.format(value / 100)
	if (typeof value === "number" && field.endsWith("Bps")) return `${(value / 100).toFixed(2)}%`
	if (Array.isArray(value)) return value.length === 0 ? "None" : value.map(String).join(", ")
	if (typeof value === "object") return JSON.stringify(value)
	return String(value)
}

/** One line per field, in a stable order; fields that say nothing new are left out. */
export function changeValueLines(values: Record<string, unknown>): ChangeValueLine[] {
	return Object.entries(values)
		.filter(([field]) => field !== "isDefault")
		.map(([field, value]) => ({
			field,
			label: FIELD_LABELS[field] ?? field,
			text: formatChangeField(field, value),
		}))
}

/** Fields whose value differs between before and after, so the view can mark them. */
export function changedFields(
	before: Record<string, unknown>,
	after: Record<string, unknown>
): Set<string> {
	const fields = new Set([...Object.keys(before), ...Object.keys(after)])
	return new Set(
		[...fields].filter(field => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
	)
}

/** ADM-10: a save response that may say the change is waiting for approval. */
export type MaybePending<T> = T & { pendingChangeRequestId?: number | null }

/** The toast text when a save was held for approval instead of applied. */
export function pendingApprovalMessage(subject: string, changeRequestId: number): string {
	return `${subject}: sent for approval (request #${changeRequestId}). The current value stays until an approver approves it.`
}
