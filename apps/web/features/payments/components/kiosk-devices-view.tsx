"use client"

import { useState, type FormEvent } from "react"
import { toast } from "sonner"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import { useAvailableLocationsQuery } from "@/features/locations/api/locations.hooks"
import {
	useKioskDevicesQuery,
	useRegisterKioskMutation,
	useRevokeKioskMutation,
} from "@/features/payments/api/kiosk.hooks"

const DATE_TIME = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

/**
 * Payment kiosks (PAY-9): register a browser as a self-service kiosk at a
 * Location, and revoke it. Registering shows a one-time setup link; opening
 * it on the kiosk's browser stores the device token there. The token is not
 * kept by QSPS, so a lost link means registering the kiosk again.
 */
export function KioskDevicesView() {
	const hydrated = useHydrated()
	const query = useKioskDevicesQuery()
	const revoke = useRevokeKioskMutation()
	const forbidden = query.error instanceof ApiError && query.error.status === 403

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				title="Kiosks"
				description="Browsers registered as self-service payment kiosks. Clients pay their unpaid booking there with an e-wallet or card; cash stays at the cashier."
			/>
			{forbidden ? (
				<p role="alert" className="text-sm">
					You do not have access to kiosks. Managing them needs the settings.payment-channels:manage
					permission. This attempt has been recorded.
				</p>
			) : (
				<>
					<RegisterKioskForm />
					{!hydrated || query.isPending ? (
						<p className="text-muted-foreground text-sm" role="status">
							Loading kiosks…
						</p>
					) : query.isError ? (
						<p role="alert" className="text-sm">
							{query.error.message}
						</p>
					) : query.data.kiosks.length === 0 ? (
						<p className="bg-card rounded-xl border p-6 text-sm">No kiosks registered yet.</p>
					) : (
						<ul className="flex flex-col gap-3" aria-label="Kiosks">
							{query.data.kiosks.map(kiosk => (
								<li
									key={kiosk.id}
									className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
								>
									<div className="flex flex-col gap-1">
										<span className="font-semibold">{kiosk.name}</span>
										<span className="text-muted-foreground text-sm">
											{kiosk.locationName} · registered {DATE_TIME.format(kiosk.createdAt)} by{" "}
											{kiosk.registeredByName}
											{kiosk.lastSeenAt ? ` · last used ${DATE_TIME.format(kiosk.lastSeenAt)}` : ""}
										</span>
									</div>
									<div className="flex items-center gap-2">
										{kiosk.revokedAt ? (
											<Badge variant="secondary">Revoked {DATE_TIME.format(kiosk.revokedAt)}</Badge>
										) : (
											<>
												<Badge variant="outline">Active</Badge>
												<Button
													type="button"
													variant="outline"
													disabled={revoke.isPending}
													onClick={() =>
														revoke.mutate(kiosk.id, {
															onSuccess: () => toast.success(`${kiosk.name} revoked`),
															onError: error => toast.error(error.message),
														})
													}
												>
													Revoke
												</Button>
											</>
										)}
									</div>
								</li>
							))}
						</ul>
					)}
				</>
			)}
		</section>
	)
}

function RegisterKioskForm() {
	const locations = useAvailableLocationsQuery()
	const register = useRegisterKioskMutation()
	const [name, setName] = useState("")
	const [locationId, setLocationId] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [setupLink, setSetupLink] = useState<string | null>(null)

	async function submit(event: FormEvent) {
		event.preventDefault()
		setError(null)
		try {
			const result = await register.mutateAsync({ name, locationId: Number(locationId) })
			setSetupLink(`${window.location.origin}/kiosk#setup=${result.deviceToken}`)
			setName("")
			setLocationId("")
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "The kiosk could not be registered")
		}
	}

	return (
		<form
			onSubmit={submit}
			className="bg-card flex flex-col gap-4 rounded-xl border p-4 sm:p-6"
			aria-label="Register a kiosk"
		>
			<h2 className="text-base font-semibold">Register a kiosk</h2>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-2">
					<Label htmlFor="kiosk-name">Name</Label>
					<Input
						id="kiosk-name"
						value={name}
						onChange={event => setName(event.target.value)}
						placeholder="Lobby kiosk 1"
						maxLength={80}
					/>
				</div>
				<div className="flex flex-col gap-2">
					<Label htmlFor="kiosk-location">Location</Label>
					<select
						id="kiosk-location"
						value={locationId}
						onChange={event => setLocationId(event.target.value)}
						className="border-input bg-background h-8 rounded-lg border px-2.5 text-sm"
					>
						<option value="">Choose a Location</option>
						{(locations.data ?? []).map(location => (
							<option key={location.id} value={location.id}>
								{location.name}
							</option>
						))}
					</select>
				</div>
			</div>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<div>
				<Button
					type="submit"
					disabled={register.isPending || name.trim() === "" || locationId === ""}
				>
					{register.isPending ? "Registering…" : "Register kiosk"}
				</Button>
			</div>
			{setupLink ? (
				<div className="flex flex-col gap-2 rounded-lg border border-dashed p-4" role="status">
					<p className="text-sm font-semibold">
						Open this link once on the kiosk&apos;s browser. It is shown only now and works like a
						key: do not share it.
					</p>
					<code className="bg-muted rounded p-2 text-xs break-all">{setupLink}</code>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={() =>
								void navigator.clipboard
									.writeText(setupLink)
									.then(() => toast.success("Setup link copied"))
									.catch(() => toast.error("Copy the link by hand"))
							}
						>
							Copy link
						</Button>
						<Button type="button" variant="outline" onClick={() => setSetupLink(null)}>
							Hide
						</Button>
					</div>
				</div>
			) : null}
		</form>
	)
}
