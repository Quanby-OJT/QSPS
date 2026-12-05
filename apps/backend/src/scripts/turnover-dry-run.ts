/**
 * `pnpm --filter @repo/backend turnover:dry-run [<out folder>] [--email <super admin email>]`
 * (RON-245): a whole turnover, end to end, against the database in
 * apps/backend/.env and the configured storage, the way the app does it:
 *
 *   1. request an export as a Super Admin (audited: turnover.request),
 *   2. wait for the background job (turnover.ready),
 *   3. download it as the requester (audited: turnover.download),
 *   4. decrypt it and check every file against manifest.json,
 *   5. print the status of each part.
 *
 * Without TURNOVER_EXPORT_KEY a throwaway key is made for this run only.
 * Exit code 0 only when the archive decrypts and every file matches.
 */
import "dotenv/config"

import { randomBytes } from "node:crypto"
import { createWriteStream } from "node:fs"
import { mkdir } from "node:fs/promises"
import { resolve } from "node:path"
import { pipeline } from "node:stream/promises"

const POLL_MS = 1000
const TIMEOUT_MS = 30 * 60 * 1000

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(name)
	return at >= 0 ? process.argv[at + 1] : undefined
}

async function main(): Promise<number> {
	let throwawayKey = false
	if (!process.env.TURNOVER_EXPORT_KEY) {
		process.env.TURNOVER_EXPORT_KEY = randomBytes(32).toString("base64")
		throwawayKey = true
	}
	// Loaded after the key is settled: env.config validates on import.
	const { and, asc, eq } = await import("drizzle-orm")
	const { roles, turnoverExports, userRoles, users } = await import("@repo/db/schema")
	const { AuditService } = await import("@/common/audit/audit.service")
	const { db } = await import("@/common/database/database.client")
	const { createFileStorage } = await import("@/common/storage/storage.module")
	const { TurnoverService } = await import("@/modules/v1/migration/turnover.service")
	const { parseTurnoverKey } = await import("@/modules/v1/migration/turnover-rules")
	const { decryptTurnoverFile, verifyTurnoverZip } =
		await import("@/modules/v1/migration/turnover-verify")

	try {
		const email = argument("--email")
		const positional = process.argv.slice(2).filter((arg, i, all) => all[i - 1] !== "--email")
		const outDir = resolve(positional.find(arg => !arg.startsWith("--")) ?? ".turnover-dry-run")
		await mkdir(outDir, { recursive: true })

		const [admin] = await db
			.select({ id: users.id, email: users.email })
			.from(users)
			.innerJoin(userRoles, eq(userRoles.userId, users.id))
			.innerJoin(roles, eq(roles.id, userRoles.roleId))
			.where(
				email
					? and(eq(roles.name, "Super Admin"), eq(users.email, email))
					: eq(roles.name, "Super Admin")
			)
			.orderBy(asc(users.createdAt))
			.limit(1)
		if (!admin) {
			console.error(email ? `${email} is not a Super Admin` : "No Super Admin found")
			return 1
		}
		console.log(`Requesting a turnover as ${admin.email}${throwawayKey ? " (throwaway key)" : ""}`)

		const service = new TurnoverService(new AuditService(), createFileStorage())
		const created = await service.request(admin.id)
		const started = Date.now()
		let status = created.status
		while (status === "queued" || status === "running") {
			if (Date.now() - started > TIMEOUT_MS) throw new Error("The export did not finish in time")
			await new Promise(done => setTimeout(done, POLL_MS))
			const [row] = await db
				.select({ status: turnoverExports.status, error: turnoverExports.error })
				.from(turnoverExports)
				.where(eq(turnoverExports.id, created.id))
			status = row?.status ?? "failed"
			if (status === "failed") throw new Error(`Export #${created.id} failed: ${row?.error}`)
		}
		console.log(
			`Export #${created.id} is ${status} after ${Math.round((Date.now() - started) / 1000)} s`
		)

		const file = await service.download(created.id, admin.id)
		const encrypted = resolve(outDir, file.fileName)
		await pipeline(file.body, createWriteStream(encrypted))
		console.log(`Downloaded ${encrypted} (${file.sizeBytes} bytes)`)

		const zipPath = resolve(outDir, `qsps-turnover-${created.id}.zip`)
		const format = await decryptTurnoverFile(
			encrypted,
			zipPath,
			parseTurnoverKey(process.env.TURNOVER_EXPORT_KEY)
		)
		const check = await verifyTurnoverZip(zipPath)
		console.log(`Decrypted (format ${format}) to ${zipPath}; checked ${check.checkedFiles} files`)
		for (const part of check.manifest.components ?? []) {
			console.log(
				`  ${part.name.padEnd(12)} ${part.status.padEnd(9)} ${part.fileCount} files, ${part.sizeBytes} bytes${part.note ? ` - ${part.note}` : ""}`
			)
		}
		for (const problem of check.problems) console.error(`  PROBLEM ${problem}`)
		return check.problems.length === 0 ? 0 : 1
	} finally {
		await db.$client.end()
	}
}

void main()
	.catch((error: unknown) => {
		console.error("Turnover dry run failed:", error instanceof Error ? error.message : error)
		return 2
	})
	.then(code => process.exit(code))
