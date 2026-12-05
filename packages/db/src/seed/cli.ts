/* eslint-disable no-console -- CLI helpers: stdout/stderr is the scripts' only UI. */
import { SeedRefusedError } from "../seed-guard.js"
import { SeedPasswordMissingError } from "./demo-env.js"

/** Print a refusal without a stack trace; anything else in full. Always exits non-zero. */
export function exitWithSeedError(error: unknown, what: string): void {
	if (error instanceof SeedRefusedError || error instanceof SeedPasswordMissingError) {
		console.error(error.message)
	} else {
		console.error(`${what} failed.`)
		console.error(error)
	}
	process.exitCode = 1
}

/** Database name and host only: never the user or password in the URL. */
export function describeDatabase(databaseUrl: string): string {
	try {
		const url = new URL(databaseUrl)
		return `${url.pathname.replace(/^\//, "") || "(default)"} on ${url.hostname}`
	} catch {
		return "(unparseable DATABASE_URL)"
	}
}
