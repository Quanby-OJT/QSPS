import type {
	TurnoverComponent,
	TurnoverComponentName,
	TurnoverComponentStatus,
	TurnoverExport,
	TurnoverExportStatus,
	TurnoverManifest,
} from "@repo/contracts"

type BadgeVariant = "default" | "secondary" | "destructive" | "outline"

export const TURNOVER_STATUS_LABELS: Record<TurnoverExportStatus, string> = {
	queued: "Queued",
	running: "Building",
	ready: "Ready",
	failed: "Failed",
	expired: "Expired",
}

export function turnoverStatusVariant(status: TurnoverExportStatus): BadgeVariant {
	if (status === "ready") return "default"
	if (status === "failed") return "destructive"
	if (status === "expired") return "outline"
	return "secondary"
}

/** RON-245: the parts of a turnover, as the screen names them. */
export const TURNOVER_COMPONENT_LABELS: Record<TurnoverComponentName, string> = {
	database: "Database",
	openapi: "API documentation",
	config: "Configuration",
	storedFiles: "Stored files",
	source: "Source code",
	docs: "System documentation",
}

export const TURNOVER_COMPONENT_STATUS_LABELS: Record<TurnoverComponentStatus, string> = {
	included: "Included",
	partial: "Partial",
	missing: "Missing",
}

export function componentStatusVariant(status: TurnoverComponentStatus): BadgeVariant {
	if (status === "included") return "default"
	if (status === "missing") return "destructive"
	return "secondary"
}

/** True while an export is queued or being built; a new one cannot start then. */
export function isBuilding(exports: Pick<TurnoverExport, "status">[]): boolean {
	return exports.some(item => item.status === "queued" || item.status === "running")
}

export function formatBytes(bytes: number | null): string {
	if (bytes === null) return "-"
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
	return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function totalRows(manifest: Pick<TurnoverManifest, "tables">): number {
	return manifest.tables.reduce((sum, table) => sum + table.rows, 0)
}

/**
 * Files in the archive. The API lists every file except stored files, which
 * it only counts (under the storedFiles part), so add that count back.
 */
export function totalFiles(manifest: Pick<TurnoverManifest, "files" | "components">): number {
	const stored = manifest.components?.find(part => part.name === "storedFiles")?.fileCount ?? 0
	return manifest.files.length + stored
}

/** Parts that are not fully in the archive; empty for exports made before parts were tracked. */
export function incompleteComponents(
	manifest: Pick<TurnoverManifest, "components">
): TurnoverComponent[] {
	return (manifest.components ?? []).filter(part => part.status !== "included")
}
