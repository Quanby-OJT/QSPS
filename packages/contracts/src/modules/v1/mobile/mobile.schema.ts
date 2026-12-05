import { z } from "zod"

/**
 * What one store needs to know about the oldest app it may still run (MOB-6).
 * `minBuild` is the build number, the number after the `+` in the app version
 * (`1.0.0+5` is build 5). `storeUrl` is where the update button goes; it is
 * null when BOQ has not set the link yet, and the app then shows no button.
 */
export const PlatformMinVersionSchema = z.object({
	minBuild: z.number().int().min(1),
	storeUrl: z.string().nullable(),
})

/**
 * The oldest build of the mobile app that may still be used, per platform
 * (MOB-6). Each value comes from a `mobile.*` Policy.
 */
export const MobileMinVersionSchema = z.object({
	android: PlatformMinVersionSchema,
	ios: PlatformMinVersionSchema,
})

export type PlatformMinVersion = z.infer<typeof PlatformMinVersionSchema>
export type MobileMinVersion = z.infer<typeof MobileMinVersionSchema>

/**
 * RON-290: whether this deployment runs in demo mode, for the banner every
 * client (web, kiosk, mobile) shows while it is on. Public: it holds no
 * secret, and a signed-out screen must show the banner too.
 */
export const DemoModeStatusSchema = z.object({
	demoMode: z.boolean(),
	/** The banner text; null when demo mode is off. */
	demoBannerText: z.string().nullable(),
})

export type DemoModeStatus = z.infer<typeof DemoModeStatusSchema>
