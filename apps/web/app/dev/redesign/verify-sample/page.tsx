import Link from "next/link"

import { StatusBadge } from "@/core/components/ui/status-badge"

import { PublicBar, PublicFooter } from "../_parts/chrome"

/** What the sample certificate's QR code opens. A made-up result, never a real document. */
export default function VerifySamplePage() {
	return (
		<>
			<PublicBar />
			<main className="mx-auto max-w-xl px-4 py-12 sm:px-6">
				<p className="inline-block border border-current px-2 py-1 text-xs font-medium">SAMPLE</p>
				<h1 className="mt-4 text-3xl font-medium tracking-tight">Sample verification result</h1>
				<p className="hl-desc mt-2 text-sm">
					This page is what a scan of the sample certificate shows. The document is not real and nothing here comes from BOQ records.
				</p>
				<section className="hl-surface mt-8 p-5" aria-label="Result">
					<StatusBadge tone="success">Matches the sample record</StatusBadge>
					<dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
						<dt className="hl-t3">Document</dt><dd>International Certificate of Vaccination</dd>
						<dt className="hl-t3">Number</dt><dd className="hl-mono">ICV-SAMPLE-0000</dd>
						<dt className="hl-t3">Issued</dt><dd className="hl-tnum">02 Dec 2026</dd>
						<dt className="hl-t3">Station</dt><dd>NAIA Terminal 3</dd>
					</dl>
				</section>
				<Link href="/dev/redesign/home" className="hl-link mt-6 inline-block text-sm">Back to the prototype home</Link>
			</main>
			<PublicFooter />
		</>
	)
}
