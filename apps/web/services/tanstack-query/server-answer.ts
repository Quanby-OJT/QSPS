/**
 * True when the server gave an answer that will not change on retry: a 4xx
 * other than 408 or 429. Anything else (no answer at all, or a 5xx) means the
 * request may never have reached the database, so it is safe to send again.
 */
export function isFinalServerAnswer(error: unknown): boolean {
	const status = (error as { status?: unknown } | null)?.status
	return (
		typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429
	)
}
