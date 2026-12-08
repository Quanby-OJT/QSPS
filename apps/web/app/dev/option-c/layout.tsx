import { Atkinson_Hyperlegible, Bricolage_Grotesque } from "next/font/google"
import Link from "next/link"
import { notFound } from "next/navigation"

import { env } from "@/env"

import "./option-c.css"

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage" })
const atkinson = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-atkinson" })

/** Dev-only prototypes of Option C, static sample data, no backend calls. */
export default function OptionCLayout({ children }: { children: React.ReactNode }) {
	if (env.NODE_ENV === "production") notFound()

	return (
		<div className={`${bricolage.variable} ${atkinson.variable} oc`}>
			<div className="oc-sunken oc-line-b px-4 py-1 text-center text-xs" style={{ borderRadius: 0 }}>
				Option C, Clinic Calm: prototype with sample data.{" "}
				<Link href="/dev/option-c" className="font-bold underline">
					All screens
				</Link>
			</div>
			{children}
		</div>
	)
}
