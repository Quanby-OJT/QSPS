import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { DemoCheckoutSchema } from "@repo/contracts"

import { getServerApiUrl } from "@/core/lib/server-utils"
import { DemoCheckoutScreen } from "@/features/demo/components/demo-checkout-screen"

export const metadata: Metadata = {
	title: "Demo checkout",
	robots: { index: false, follow: false },
}

function first(value: string | string[] | undefined): string | undefined {
	return Array.isArray(value) ? value[0] : value
}

/**
 * RON-285: the hosted page of the demo gateways (demo GCash, Maya, card,
 * Landbank Link.Biz). No real money moves. Reached from the gateway's signed
 * checkout link with no session (the mobile app opens it in a browser).
 * Answers 404 whenever the API does: demo mode off, a wrong link signature,
 * or an unknown transaction.
 */
export default async function DemoCheckoutPage({
	params,
	searchParams,
}: {
	params: Promise<{ provider: string; reference: string }>
	searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
	const { provider, reference } = await params
	const query = await searchParams
	const returnUrl = first(query.return)
	const sig = first(query.sig)
	if (!returnUrl || !sig) notFound()

	const search = new URLSearchParams({ return: returnUrl, sig })
	const response = await fetch(
		`${getServerApiUrl()}/demo/checkout/${encodeURIComponent(provider)}/${encodeURIComponent(reference)}?${search.toString()}`,
		{ cache: "no-store" }
	)
	if (!response.ok) notFound()
	const checkout = DemoCheckoutSchema.safeParse(await response.json())
	if (!checkout.success) notFound()

	return (
		<main className="bg-muted/30 flex min-h-dvh items-center justify-center p-6">
			<DemoCheckoutScreen
				checkout={checkout.data}
				link={{
					providerCode: provider,
					transactionNumber: reference,
					return: returnUrl,
					sig,
				}}
			/>
		</main>
	)
}
