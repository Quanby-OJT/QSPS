import { dehydrate, hydrate, QueryClient } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { shouldDehydrateMutation } from "@/services/tanstack-query/query-client"
import { resumeInterruptedOfflineMutations } from "@/features/processing/api/offline-mutations"

const belongs = vi.hoisted(() => vi.fn(() => true))

vi.mock("@/services/tanstack-query/paused-mutation-identity", async importOriginal => ({
	...(await importOriginal<object>()),
	belongsToCurrentIdentity: belongs,
}))

const key = ["offline", "processing", "assess"] as const
const variables = { op: { clientOpId: "op-1", createdAt: "2026-12-03T00:00:00.000Z" } }

async function failWhileServerIsDown(): Promise<ReturnType<typeof dehydrate>> {
	const before = new QueryClient()
	await before
		.getMutationCache()
		.build(before, {
			mutationKey: key,
			retry: false,
			mutationFn: () => Promise.reject(new TypeError("Failed to fetch")),
		})
		.execute(variables)
		.catch(() => undefined)
	return dehydrate(before, { shouldDehydrateMutation })
}

describe("resumeInterruptedOfflineMutations", () => {
	it("keeps a sync that failed without a server answer and sends it again after reload", async () => {
		const saved = await failWhileServerIsDown()
		expect(saved.mutations).toHaveLength(1)

		const send = vi.fn((_: unknown) => Promise.resolve({ ok: true }))
		const after = new QueryClient()
		after.setMutationDefaults(key, { mutationFn: send, retry: false })
		hydrate(after, saved)

		belongs.mockReturnValue(true)
		expect(resumeInterruptedOfflineMutations(after)).toBe(1)
		await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
		expect(send.mock.calls[0]?.[0]).toEqual(variables)
	})

	it("drops an interrupted sync that belongs to a different signed-in user", async () => {
		const saved = await failWhileServerIsDown()
		const send = vi.fn((_: unknown) => Promise.resolve({ ok: true }))
		const after = new QueryClient()
		after.setMutationDefaults(key, { mutationFn: send, retry: false })
		hydrate(after, saved)

		belongs.mockReturnValue(false)
		expect(resumeInterruptedOfflineMutations(after)).toBe(0)
		expect(after.getMutationCache().getAll()).toHaveLength(0)
		expect(send).not.toHaveBeenCalled()
	})
})
