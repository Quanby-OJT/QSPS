"use client"

import { useState } from "react"
import Link from "next/link"

import { LegacyManualVerificationSchema, type LegacyManualVerificationInput } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	useLegacyManualVerificationQuery,
	useLegacyQrVerificationQuery,
} from "@/features/certificates/api/verification.hooks"
import {
	VerificationCard,
	VerificationShell,
} from "@/features/certificates/components/document-verification"
import { VerificationResult } from "@/features/certificates/components/verification-result"

/**
 * MIG-4: the page an old verification URL or a QR code printed by the old
 * system lands on. Public; reads only from QSPS. With nothing to look up, it
 * shows the manual check by number and birth date instead.
 */
export function LegacyVerification({ content }: { content: string | null }) {
	if (!content) return <LegacyManualVerification />
	return <LegacyQrVerification content={content} />
}

function LegacyQrVerification({ content }: { content: string }) {
	const result = useLegacyQrVerificationQuery(content)

	return (
		<VerificationShell description="What QSPS has on record for this document, issued before QSPS.">
			<VerificationCard role="status">
				<VerificationResult isPending={result.isPending} error={result.error} data={result.data} />
			</VerificationCard>
			<Link
				href="/verify/legacy"
				className="text-primary inline-flex min-h-11 items-center self-start font-semibold hover:underline"
			>
				Check an older document by its number →
			</Link>
		</VerificationShell>
	)
}

/** Manual check of a document issued before QSPS: its number plus the holder's birth date. */
function LegacyManualVerification() {
	const [documentNumber, setDocumentNumber] = useState("")
	const [birthDate, setBirthDate] = useState("")
	const [formError, setFormError] = useState<string | null>(null)
	const [submitted, setSubmitted] = useState<LegacyManualVerificationInput | null>(null)
	const result = useLegacyManualVerificationQuery(submitted)

	function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const parsed = LegacyManualVerificationSchema.safeParse({ documentNumber, birthDate })
		if (!parsed.success) {
			setFormError(parsed.error.issues[0]?.message ?? "Check the details and try again")
			return
		}
		setFormError(null)
		setSubmitted(parsed.data)
	}

	return (
		<VerificationShell
			title="Verify an older document"
			description="For a document BOQ issued before QSPS. Enter its document number and the holder's birth date."
		>
			<form onSubmit={submit} noValidate>
				<VerificationCard>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="legacy-number">Document number</Label>
						<Input
							id="legacy-number"
							placeholder="As printed on the document"
							value={documentNumber}
							maxLength={100}
							autoComplete="off"
							onChange={event => setDocumentNumber(event.target.value)}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="legacy-birth-date">Holder&apos;s birth date</Label>
						<Input
							id="legacy-birth-date"
							type="date"
							value={birthDate}
							autoComplete="off"
							onChange={event => setBirthDate(event.target.value)}
						/>
					</div>
					{formError ? (
						<p role="alert" className="text-destructive text-sm">
							{formError}
						</p>
					) : null}
					<Button type="submit" size="lg" className="w-full" disabled={result.isFetching}>
						{result.isFetching ? "Checking…" : "Verify document"}
					</Button>
				</VerificationCard>
			</form>

			{submitted ? (
				<VerificationCard role="status">
					<VerificationResult
						isPending={result.isPending}
						error={result.error}
						data={result.data}
					/>
				</VerificationCard>
			) : null}

			<Link
				href="/verify"
				className="text-primary inline-flex min-h-11 items-center self-start font-semibold hover:underline"
			>
				Document issued by QSPS? Check it with the code under its QR code →
			</Link>
		</VerificationShell>
	)
}
