import Link from "next/link"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { linkButton } from "@/core/lib/link-button"

import { Certificate } from "../_parts/certificate"
import { PublicBar, PublicFooter } from "../_parts/chrome"

const STEPS = [
	["Book a slot", "Pick the service, the station and an open date and time. You get a reference number right away."],
	["Pay online", "Pay before your slot's hold ends. Your e-Receipt arrives with its own QR code."],
	["Visit the station", "Show your reference number. Staff check you in and complete your assessment."],
	["Get your document", "Download your certificate from My Documents. Its QR code proves it came from BOQ."],
] as const

const SERVICES = [
	["Vaccination", ["Yellow fever", "Polio vaccine", "MMR (measles, mumps and rubella)"]],
	["International certification", ["Duplicate or re-issuance of an ICV", "International certificate for COVID-19"]],
	["Physical examination", ["PE for Filipino nationals", "PE for foreign nationals", "Seminars"]],
] as const

export default function HomePage() {
	return (
		<>
			<PublicBar />
			<main>
				<section className="overflow-hidden">
					<div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-6 lg:min-h-[32rem] lg:grid-cols-[1fr_1.1fr] lg:items-center lg:px-8 lg:py-16">
						<div>
							<h1 className="max-w-[16ch] text-4xl font-medium tracking-tight sm:text-5xl">
								Book, pay and collect quarantine certificates online
							</h1>
							<p className="hl-desc mt-6 max-w-[48ch] text-lg leading-relaxed">
								Choose a Bureau of Quarantine station and a time, pay securely, and keep every certificate in one account.
							</p>
							<div className="mt-8 flex flex-wrap items-center gap-4">
								<Link href="/dev/redesign/client-booking" className={linkButton({ size: "lg" })}>
									Book an appointment
								</Link>
								<Link href="#verify" className="hl-quiet hl-link">Verify a document</Link>
							</div>
						</div>
						<div className="flex justify-center lg:justify-end lg:pl-8">
							<Certificate className="lg:translate-x-12" />
						</div>
					</div>
					<p className="hl-line-t hl-t3 mx-auto flex max-w-6xl flex-wrap gap-x-8 gap-y-2 px-4 py-4 text-xs sm:px-6 lg:px-8">
						<span>22 BOQ stations nationwide</span>
						<span>Online booking and payment with an e-Receipt</span>
						<span>QR-verified certificates</span>
					</p>
				</section>

				<section aria-labelledby="how" className="hl-sunken hl-line-t">
					<div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
						<h2 id="how" className="text-2xl font-medium tracking-tight sm:text-3xl">How it works</h2>
						<ol className="mt-12 grid gap-0 lg:grid-cols-4 lg:gap-8">
							{STEPS.map(([title, text], i) => (
								<li
									key={title}
									className="relative border-l border-(color:--h-line-strong) pb-8 pl-8 last:border-transparent last:pb-0 lg:border-l-0 lg:border-t lg:pb-0 lg:pl-0 lg:pt-8 lg:last:border-t"
								>
									<span className="hl-tnum absolute -left-4 top-0 flex size-8 items-center justify-center rounded-full bg-(--h-blue) text-sm font-medium text-(color:--h-bg) lg:-top-4 lg:left-0">
										{i + 1}
									</span>
									<h3 className="text-base font-medium">{title}</h3>
									<p className="hl-t2 mt-2 text-sm leading-relaxed">{text}</p>
								</li>
							))}
						</ol>
					</div>
				</section>

				<section id="services" aria-labelledby="svc" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
					<div className="grid gap-8 lg:grid-cols-[1fr_2fr]">
						<div>
							<h2 id="svc" className="text-2xl font-medium tracking-tight sm:text-3xl">Services</h2>
							<p className="hl-t2 mt-3 max-w-[32ch] text-sm leading-relaxed">As listed on the official BOQ site.</p>
						</div>
						<div className="flex flex-col gap-8">
							{SERVICES.map(([group, items]) => (
								<div key={group}>
									<h3 className="hl-t3 pb-2 text-sm font-medium">{group}</h3>
									<ul>
										{items.map(item => (
											<li key={item} className="hl-line-t hl-row flex min-h-12 items-center justify-between gap-4 px-2">
												<span>{item}</span>
												<span className="hl-link text-sm">Book</span>
											</li>
										))}
									</ul>
								</div>
							))}
						</div>
					</div>
				</section>

				<section id="verify" aria-labelledby="ver" className="hl-sunken hl-line-t">
					<div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:items-center lg:px-8">
						<div>
							<h2 id="ver" className="text-2xl font-medium tracking-tight">Verify a document</h2>
							<p className="hl-t2 mt-2 max-w-[44ch] text-sm leading-relaxed">
								Enter the document number and code printed on a certificate, or scan its QR code.
							</p>
						</div>
						<form className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" aria-label="Verify a document">
							<div className="flex flex-col gap-2">
								<Label htmlFor="docno">Document number</Label>
								<Input id="docno" className="hl-mono h-11" />
							</div>
							<div className="flex flex-col gap-2">
								<Label htmlFor="doccode">Code</Label>
								<Input id="doccode" className="hl-mono h-11" />
							</div>
							<Button type="button" className="h-11 px-6">Verify</Button>
						</form>
					</div>
				</section>
			</main>
			<PublicFooter />
		</>
	)
}
