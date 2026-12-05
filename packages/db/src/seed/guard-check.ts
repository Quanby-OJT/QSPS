/* eslint-disable no-console -- CLI entrypoint: stdout/stderr is this script's only UI. */
import "dotenv/config"

import { exitWithSeedError } from "./cli.js"
import { prepareDemoSeed } from "./demo-env.js"

/**
 * RON-280: first step of `db:seed:demo` and `db:reset:demo`. Runs the guard
 * before `migrate` (or the reset) opens any connection, so a refused run
 * touches nothing at all.
 */
try {
	const plan = prepareDemoSeed(process.env, process.argv.slice(2))
	for (const warning of plan.warnings) console.warn(warning)
} catch (error) {
	exitWithSeedError(error, "Demo seed check")
}
