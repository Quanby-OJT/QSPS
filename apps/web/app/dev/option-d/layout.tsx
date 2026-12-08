import { Plus_Jakarta_Sans } from "next/font/google"
import Link from "next/link"
import { notFound } from "next/navigation"

import { env } from "@/env"

import { SmoothScroll } from "./_parts/motion"

import "./option-d.css"

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" })

/** Dev-only prototypes of Option D, static sample data, no backend calls. */
export default function OptionDLayout({ children }: { children: React.ReactNode }) {
	if (env.NODE_ENV === "production") notFound()

	return (
		<div className={`${jakarta.variable} od`}>
			<SmoothScroll />
			<div
				style={{
					padding: "0.25rem 1rem",
					textAlign: "center",
					fontSize: "0.75rem",
					background: "var(--e-mist)",
					borderBottom: "1px solid var(--e-line)",
				}}
			>
				Option D, e-Service: prototype with sample data.{" "}
				<Link href="/dev/option-d" className="od-link">
					All screens
				</Link>
			</div>
			{children}
		</div>
	)
}
