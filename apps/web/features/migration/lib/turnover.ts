import type { TurnoverExport, TurnoverExportStatus, TurnoverManifest } from "@repo/contracts"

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

/** True while an export is queued or being built; a new one cannot start then. */
export function isBuilding(exports: Pick<TurnoverExport, "status">[]): boolean {
	return exports.some(item => item.status === "queued" || item.status === "running")
}

export function formatBytes(bytes: number | null): string {
	if (bytes === null) return "-"
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function totalRows(manifest: Pick<TurnoverManifest, "tables">): number {
	return manifest.tables.reduce((sum, table) => sum + table.rows, 0)
}
