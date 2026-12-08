import Link from "next/link"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

import { Icon } from "./_parts/icon"
import { PageEnter } from "./_parts/motion"

const SCREENS = [
	["home", "Home"],
	["sign-in", "Sign in"],
	["client-booking", "Client booking, step 3"],
	["processing-queue", "Staff processing queue (compact)"],
	["user-management", "User Management (compact)"],
] as const

export default function OptionDIndex() {
	return (
		<PageEnter>
			<div className="od-sec-navy od-dark" style={{ minHeight: "calc(100svh - 28px)" }}>
				<main
					className="od-wrap"
					style={{ maxWidth: "48rem", paddingBlock: "clamp(3rem, 9vw, 7rem)" }}
				>
					<p data-enter className="od-eyebrow">
						Prototype
					</p>
					<h1 data-enter className="od-h1" style={{ marginTop: "1rem" }}>
						Option D, e-Service
					</h1>
					<p data-enter className="od-lede" style={{ marginTop: "1rem" }}>
						A premium digital-government look: a dark hero with the top actions in view, then light
						sections, large rounded cards and a stats row. Staff screens use the compact density.
					</p>
					<ul style={{ marginTop: "3rem" }}>
						{SCREENS.map(([slug, label], i) => (
							<li key={slug} data-enter>
								<Link href={`/dev/option-d/${slug}`} className="od-row">
									<span className="od-n od-num">{String(i + 1).padStart(2, "0")}</span>
									<span>{label}</span>
									<Icon icon={ArrowRight01Icon} className="od-arrow" />
								</Link>
							</li>
						))}
						<li style={{ borderTop: "1px solid rgb(255 255 255 / 20%)" }} aria-hidden />
					</ul>
				</main>
			</div>
		</PageEnter>
	)
}
