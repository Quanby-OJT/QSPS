/**
 * MIG-5: what a rehearsal measured for each staging file, and the sign-off
 * sheet BOQ fills in. Pure, so it is tested without a running QSPS.
 */

/** The batch fields the rehearsal reads (ImportBatch in @repo/contracts). */
export interface BatchCounts {
	id: number
	entity: string
	mode: "dry-run" | "commit"
	status: string
	sourceCount: number
	validCount: number
	invalidCount: number
	duplicateCount: number
	reviewCount: number
	importedCount: number
	skippedCount: number
	error: string | null
}

export interface FileResult {
	file: string
	entity: string
	batch: BatchCounts
	durationMs: number
}

/**
 * Share of a file's records that would load: valid ones for a dry-run,
 * imported plus skipped for a commit. An empty file counts as fully loaded.
 */
export function passRate(batch: BatchCounts): number {
	if (batch.sourceCount === 0) return 1
	const good = batch.mode === "commit" ? batch.importedCount + batch.skippedCount : batch.validCount
	return good / batch.sourceCount
}

export function passes(batch: BatchCounts, threshold: number): boolean {
	return batch.status !== "failed" && passRate(batch) >= threshold
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`

/** The rehearsal summary in Markdown: per-file counts, pass or fail, and blank sign-off lines. */
export function rehearsalMarkdown(input: {
	startedAt: string
	totalMs: number
	threshold: number
	mode: "dry-run" | "commit"
	apiHost: string
	results: readonly FileResult[]
}): string {
	const rows = input.results.map(({ file, entity, batch, durationMs }) =>
		[
			file,
			entity,
			`#${batch.id}`,
			batch.sourceCount,
			batch.mode === "commit" ? batch.importedCount : batch.validCount,
			batch.invalidCount,
			batch.duplicateCount,
			batch.reviewCount,
			percent(passRate(batch)),
			passes(batch, input.threshold) ? "PASS" : "BELOW THRESHOLD",
			`${(durationMs / 1000).toFixed(1)} s`,
		].join(" | ")
	)
	const allPass = input.results.every(r => passes(r.batch, input.threshold))
	return [
		"# MIG-5 rehearsal",
		"",
		`- Started: ${input.startedAt}`,
		`- Mode: ${input.mode}${input.mode === "dry-run" ? " (nothing written to live tables)" : ""}`,
		`- QSPS: ${input.apiHost}`,
		`- Threshold: ${percent(input.threshold)} of each file's records`,
		`- Run time: ${(input.totalMs / 1000).toFixed(1)} s`,
		`- Result: ${allPass ? "every file at or above the threshold" : "at least one file below the threshold"}`,
		"",
		`| File | Entity | Batch | Source | ${
			input.mode === "commit" ? "Imported" : "Valid"
		} | Invalid | Duplicate | Review | Rate | Result | Time |`,
		"| --- | --- | --- | --: | --: | --: | --: | --: | --: | --- | --: |",
		...rows.map(row => `| ${row} |`),
		"",
		input.mode === "dry-run"
			? "In a dry-run each file is checked against what QSPS already holds, so bookings, payments and documents whose clients, bookings or code mappings are not yet committed show as invalid. Only a commit rehearsal on a staging copy measures those files fully."
			: "Reconciliation CSVs for every batch are in reports/.",
		"",
		"## Sign-off (BOQ)",
		"",
		"| Entity | Reconciliation reviewed by | Date | Signature |",
		"| --- | --- | --- | --- |",
		...input.results.map(r => `| ${r.entity} (${r.file}) | | | |`),
		"",
	].join("\n")
}
