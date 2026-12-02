"use client"

import { useState, type FormEvent } from "react"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useAccountDeletionInfoQuery, useDeleteAccountMutation } from "../api/delete-account.hooks"

/** AUTH-5: a client deletes their own account from the Account page. */
export function DeleteAccountCard() {
	const hydrated = useHydrated()
	const info = useAccountDeletionInfoQuery()
	const remove = useDeleteAccountMutation()
	const [open, setOpen] = useState(false)
	const [password, setPassword] = useState("")
	const [confirm, setConfirm] = useState("")
	const [error, setError] = useState<string | null>(null)

	if (!hydrated || !info.data?.allowed) return null
	const { hasPassword, recentSignInMinutes } = info.data
	const ready = confirm === "DELETE" && (!hasPassword || password.length > 0)

	function close() {
		setOpen(false)
		setPassword("")
		setConfirm("")
		setError(null)
	}

	function submit(event: FormEvent) {
		event.preventDefault()
		setError(null)
		remove.mutate(
			{ confirm: "DELETE", password: hasPassword ? password : undefined },
			{
				onSuccess: () => toast.success("Your account was deleted"),
				onError: failure => setError(failure.message),
			}
		)
	}

	return (
		<Card>
			<CardContent className="flex flex-col gap-4">
				<div className="flex flex-col gap-1.5">
					<h2 className="text-lg font-bold">Delete account</h2>
					<p className="text-muted-foreground text-sm">
						Deleting your account signs you out on every device and removes your name, email, mobile
						number, birth date, nationality and gender. You cannot undo this.
					</p>
					<p className="text-muted-foreground text-sm">
						Your bookings, payments, receipts and issued documents are kept as government records,
						shown as &quot;Deleted user&quot;. Finish or cancel any active booking first.
					</p>
				</div>
				{open ? (
					<form onSubmit={submit} className="flex flex-col gap-4">
						{hasPassword ? (
							<Field>
								<FieldLabel htmlFor="delete-account-password">Password</FieldLabel>
								<PasswordInput
									id="delete-account-password"
									value={password}
									onChange={event => setPassword(event.target.value)}
									autoComplete="current-password"
								/>
							</Field>
						) : (
							<FieldDescription>
								For your security, you must have signed in within the last {recentSignInMinutes}{" "}
								minutes. If not, sign out, sign in again with your text message code, and come back.
							</FieldDescription>
						)}
						<Field>
							<FieldLabel htmlFor="delete-account-confirm">Type DELETE to confirm</FieldLabel>
							<Input
								id="delete-account-confirm"
								value={confirm}
								onChange={event => setConfirm(event.target.value)}
								autoComplete="off"
							/>
						</Field>
						{error ? <FieldError>{error}</FieldError> : null}
						<div className="flex gap-2">
							<Button type="submit" variant="destructive" disabled={!ready || remove.isPending}>
								{remove.isPending ? "Deleting..." : "Delete my account"}
							</Button>
							<Button type="button" variant="outline" onClick={close}>
								Cancel
							</Button>
						</div>
					</form>
				) : (
					<Button
						type="button"
						variant="destructive"
						className="self-start"
						onClick={() => setOpen(true)}
					>
						Delete my account
					</Button>
				)}
			</CardContent>
		</Card>
	)
}
