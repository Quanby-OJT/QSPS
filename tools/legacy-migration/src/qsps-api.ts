import { readFile } from "node:fs/promises"
import { basename } from "node:path"

import type { BatchCounts } from "./rehearsal-report"

/**
 * MIG-5: the few QSPS calls the scripts make, with the session cookie of a
 * user holding `migration.imports:manage` (copied from the browser after
 * sign-in and MFA). Every call is audited by QSPS as that user.
 */
export class QspsApi {
	constructor(
		private readonly baseUrl: string,
		private readonly cookie: string
	) {}

	private async request(path: string, init: RequestInit = {}): Promise<Response> {
		const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
			...init,
			headers: { ...(init.headers ?? {}), cookie: this.cookie },
		})
		if (response.status === 401 || response.status === 403) {
			throw new Error(
				`QSPS answered ${response.status}: sign in as a user with migration.imports:manage and copy a fresh session cookie into QSPS_COOKIE`
			)
		}
		if (!response.ok) {
			throw new Error(
				`QSPS answered ${response.status} for ${path}: ${(await response.text()).slice(0, 300)}`
			)
		}
		return response
	}

	/** Uploads one staging file; QSPS runs the dry-run and returns the batch. */
	async upload(entity: string, filePath: string): Promise<BatchCounts> {
		const body = new FormData()
		body.append("entity", entity)
		body.append(
			"file",
			new Blob([await readFile(filePath)], { type: "text/csv" }),
			basename(filePath)
		)
		return (
			await this.request("/migration/import-batches", { method: "POST", body })
		).json() as Promise<BatchCounts>
	}

	async batch(id: number): Promise<BatchCounts> {
		return (await this.request(`/migration/import-batches/${id}`)).json() as Promise<BatchCounts>
	}

	async commit(id: number): Promise<BatchCounts> {
		return (
			await this.request(`/migration/import-batches/${id}/commit`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: "{}",
			})
		).json() as Promise<BatchCounts>
	}

	/** The reconciliation CSV of a batch (MIG-1 Flow F step 4). */
	async report(id: number): Promise<string> {
		return (await this.request(`/migration/import-batches/${id}/report`)).text()
	}

	/** MIG-4 public lookup of a legacy QR code; null when QSPS has no record. */
	async verifyLegacy(content: string): Promise<Record<string, unknown> | null> {
		const response = await fetch(
			`${this.baseUrl.replace(/\/$/, "")}/certificates/legacy-verify?${new URLSearchParams({ content }).toString()}`
		)
		if (response.status === 404 || response.status === 400) return null
		if (!response.ok) throw new Error(`QSPS answered ${response.status} for a QR lookup`)
		return (await response.json()) as Record<string, unknown>
	}
}
