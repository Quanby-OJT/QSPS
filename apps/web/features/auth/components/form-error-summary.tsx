"use client"

import { useEffect, useRef } from "react"

import { Alert } from "@/core/components/ui/alert"

export interface FormErrorItem {
	id: string
	label: string
	message: string
}

/**
 * Turns TanStack Form's per-field errors into summary rows, in the order of
 * `labels`. Each id is the field's input id, so the row can focus it.
 */
export function summarizeFieldErrors(
	meta: Record<string, { errors: unknown[] } | undefined>,
	labels: Record<string, string>
): FormErrorItem[] {
	return Object.entries(labels).flatMap(([id, label]) => {
		const first = meta[id]?.errors?.[0]
		const message =
			typeof first === "string" ? first : (first as { message?: string } | undefined)?.message
		return message ? [{ id, label, message }] : []
	})
}

/**
 * Error summary at the top of a form (UI-13). After a failed submit it takes
 * focus, and each row jumps to its field. The inline errors stay. It adds
 * nothing to what the form checks: it only lists the errors the form has.
 */
export function FormErrorSummary({
	attempts,
	errors,
}: {
	/** The form's submission attempts: focus moves again on every failed attempt. */
	attempts: number
	errors: FormErrorItem[]
}) {
	const ref = useRef<HTMLDivElement>(null)
	const count = errors.length

	useEffect(() => {
		if (attempts > 0 && count > 0) ref.current?.focus()
	}, [attempts, count])

	if (attempts === 0 || count === 0) return null

	return (
		<Alert
			ref={ref}
			variant="destructive"
			tabIndex={-1}
			aria-labelledby="form-error-summary-title"
			data-testid="form-error-summary"
			className="gap-1 p-3"
		>
			<p id="form-error-summary-title" className="font-semibold">
				There is a problem
			</p>
			<ul className="list-disc pl-5">
				{errors.map(error => (
					<li key={error.id}>
						<a
							href={`#${error.id}`}
							className="underline underline-offset-4"
							onClick={event => {
								event.preventDefault()
								document.getElementById(error.id)?.focus()
							}}
						>
							{error.label}: {error.message}
						</a>
					</li>
				))}
			</ul>
		</Alert>
	)
}
