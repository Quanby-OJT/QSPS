import type { ImportBatch, ImportBatchStatus, ImportEntity, ImportRowStatus } from "@repo/contracts"

type BadgeVariant = "default" | "secondary" | "destructive" | "outline"

export const ENTITY_LABELS: Record<ImportEntity, string> = {
	locations: "Locations",
	services: "Services",
	users: "Client accounts",
	code_mappings: "Code mappings",
	bookings: "Bookings",
	payments: "Payments",
	documents: "Issued documents",
}

export const BATCH_STATUS_LABELS: Record<ImportBatchStatus, string> = {
	validated: "Dry-run checked",
	committing: "Importing",
	committed: "Committed",
	failed: "Stopped",
}

export const ROW_STATUSES = [
	"valid",
	"invalid",
	"duplicate",
	"review",
	"imported",
	"skipped",
] as const

export const ROW_STATUS_LABELS: Record<ImportRowStatus, string> = {
	valid: "Valid",
	invalid: "Invalid",
	duplicate: "Duplicate",
	review: "Needs review",
	imported: "Imported",
	skipped: "Skipped",
}

export function batchStatusVariant(status: ImportBatchStatus): BadgeVariant {
	if (status === "failed") return "destructive"
	if (status === "committed") return "default"
	if (status === "committing") return "secondary"
	return "outline"
}

export function rowStatusVariant(status: ImportRowStatus): BadgeVariant {
	if (status === "invalid" || status === "duplicate") return "destructive"
	if (status === "review") return "secondary"
	if (status === "imported") return "default"
	if (status === "skipped") return "secondary"
	return "outline"
}

/** A dry-run checked batch with valid records can be committed; a stopped batch can always be resumed, to finish it. */
export function canCommit(batch: Pick<ImportBatch, "status" | "validCount">): boolean {
	return batch.status === "failed" || (batch.status === "validated" && batch.validCount > 0)
}

export function commitLabel(batch: Pick<ImportBatch, "status" | "validCount">): string {
	const n = batch.validCount
	if (batch.status === "failed") return n > 0 ? `Resume import (${n} left)` : "Finish import"
	return `Commit ${n} valid record${n === 1 ? "" : "s"}`
}

/** The record as key=value pairs, cut to `max` characters. */
export function rawPreview(raw: Record<string, unknown>, max = 140): string {
	const text = Object.entries(raw)
		.map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
		.join(", ")
	return text.length > max ? `${text.slice(0, max - 3)}...` : text
}

export function pageCount(total: number, pageSize: number): number {
	return Math.max(1, Math.ceil(total / pageSize))
}

export function formatManilaDateTime(value: Date | string | null): string {
	if (!value) return "-"
	const date = typeof value === "string" ? new Date(value) : value
	return date.toLocaleString("en-PH", {
		timeZone: "Asia/Manila",
		dateStyle: "medium",
		timeStyle: "short",
	})
}
