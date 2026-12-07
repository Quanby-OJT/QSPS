import Link from "next/link"

import { Seal } from "./chrome"
import { SampleQr } from "./qr"

/** Round endorsement stamp: station and date on the ring. Gold is used here and on the seal only. */
function Stamp() {
	return (
		<svg viewBox="0 0 96 96" className="hl-stamp size-24" role="img" aria-label="Endorsement stamp, NAIA Terminal 3, 2 December 2026">
			<defs>
				<path id="stamp-ring" d="M48 48 m-34 0 a34 34 0 1 1 68 0 a34 34 0 1 1 -68 0" />
			</defs>
			<circle cx="48" cy="48" r="45" fill="none" stroke="oklch(0.62 0.13 85)" strokeWidth="2" />
			<circle cx="48" cy="48" r="26" fill="none" stroke="oklch(0.62 0.13 85)" strokeWidth="1" />
			<text fontSize="9" fontWeight="500" letterSpacing="1.5" fill="oklch(0.5 0.11 80)">
				<textPath href="#stamp-ring" startOffset="0">NAIA TERMINAL 3 · 02 DEC 2026 ·</textPath>
			</text>
			<text x="48" y="52" textAnchor="middle" fontSize="11" fontWeight="500" fill="oklch(0.5 0.11 80)">ISSUED</text>
		</svg>
	)
}

/**
 * International Certificate of Vaccination as a printed object, clearly marked SAMPLE.
 * The QR opens the sample verification page. No real person, number or document.
 */
export function Certificate({ className = "" }: { className?: string }) {
	return (
		<Link
			href="/dev/redesign/verify-sample"
			aria-label="Open the sample verification result"
			className={`hl-paper relative block w-full max-w-md p-5 sm:p-6 ${className}`}
		>
			<div className="flex items-start justify-between gap-4">
				<div className="flex items-center gap-3">
					<Seal className="h-10" />
					<div className="leading-snug">
						<p className="text-sm font-medium">Bureau of Quarantine</p>
						<p className="text-xs opacity-70">International Certificate of Vaccination</p>
					</div>
				</div>
				<span className="border border-current px-2 py-1 text-xs font-medium">SAMPLE</span>
			</div>

			<dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
				<dt className="opacity-70">Name</dt>
				<dd className="font-medium">Juan Sample dela Cruz</dd>
				<dt className="opacity-70">Vaccine</dt>
				<dd>Yellow fever</dd>
				<dt className="opacity-70">Given</dt>
				<dd className="hl-tnum">02 Dec 2026</dd>
				<dt className="opacity-70">Station</dt>
				<dd>NAIA Terminal 3</dd>
				<dt className="opacity-70">Document</dt>
				<dd className="hl-mono">ICV-SAMPLE-0000</dd>
			</dl>

			<div className="mt-6 flex items-end justify-between gap-4">
				<div className="relative">
					<Stamp />
				</div>
				<SampleQr size={96} />
			</div>
			<p className="mt-4 text-xs opacity-70">Sample document for design review. Not valid for travel.</p>
		</Link>
	)
}
