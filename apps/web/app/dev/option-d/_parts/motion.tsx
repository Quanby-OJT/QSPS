"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { useGSAP } from "@gsap/react"
import { gsap } from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import Lenis from "lenis"

import "lenis/dist/lenis.css"

gsap.registerPlugin(ScrollTrigger, useGSAP)

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Lenis smooth scroll, driven by the gsap ticker so ScrollTrigger stays in step. Off under reduced motion. */
export function SmoothScroll() {
	useEffect(() => {
		if (reduced()) return
		const lenis = new Lenis({ lerp: 0.12, anchors: true })
		const tick = (t: number) => lenis.raf(t * 1000)
		lenis.on("scroll", ScrollTrigger.update)
		gsap.ticker.add(tick)
		gsap.ticker.lagSmoothing(0)
		return () => {
			gsap.ticker.remove(tick)
			lenis.destroy()
		}
	}, [])
	return null
}

/** The one page entrance: every [data-enter] inside rises and fades in, 80ms apart. */
export function PageEnter({ children, className }: { children: ReactNode; className?: string }) {
	const ref = useRef<HTMLDivElement>(null)
	useGSAP(
		() => {
			if (reduced()) return
			gsap.fromTo(
				"[data-enter]",
				{ opacity: 0, y: 18 },
				{
					opacity: 1,
					y: 0,
					duration: 0.7,
					ease: "power3.out",
					stagger: 0.08,
					delay: 0.1,
					clearProps: "transform",
				}
			)
		},
		{ scope: ref }
	)
	return (
		<div ref={ref} className={className}>
			{children}
		</div>
	)
}

/** Section reveal: each [data-r] inside (or the block itself) rises and fades in once, at 85% of the viewport. */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
	const ref = useRef<HTMLDivElement>(null)
	useGSAP(
		() => {
			const el = ref.current
			if (!el || reduced()) return
			const parts = el.querySelectorAll("[data-r]")
			gsap.from(parts.length ? parts : el, {
				opacity: 0,
				y: 24,
				duration: 0.75,
				ease: "power3.out",
				stagger: 0.1,
				clearProps: "transform,opacity",
				scrollTrigger: { trigger: el, start: "top 85%", once: true },
			})
		},
		{ scope: ref }
	)
	return (
		<div ref={ref} className={className}>
			{children}
		</div>
	)
}
