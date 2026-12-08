import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google"
import Link from "next/link"
import { notFound } from "next/navigation"

import { env } from "@/env"

import "./harbor.css"

const plexSans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-sans" })
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono" })

/** Dev-only prototypes of the web redesign, static sample data, no backend calls. */
export default function RedesignLayout({ children }: { children: React.ReactNode }) {
	if (env.NODE_ENV === "production") notFound()

	return (
		<div className={`${plexSans.variable} ${plexMono.variable} hl`}>
			<div className="hl-sunken hl-line-b hl-t2 px-4 py-1 text-center text-xs">
				Prototype with sample data.{" "}
				<Link href="/dev/redesign" className="hl-link">
					All screens
				</Link>
			</div>
			{children}
		</div>
	)
}
